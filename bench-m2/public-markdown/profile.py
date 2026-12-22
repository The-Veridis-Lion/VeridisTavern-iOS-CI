# The stock simulator's RWI transport and two clock anchors from the iOS harness.
# Collect only event durations. The page is generated entirely for this test.
import json, math, plistlib, re, socket, stat, struct, subprocess, time, uuid
from pathlib import Path
from collections import Counter
from urllib.parse import urlsplit

KINDS = frozenset(("RenderingFrame", "Layout", "RecalculateStyles", "Paint", "Composite", "EvaluateScript",
                   "FunctionCall", "EventDispatch", "TimerFire", "FireAnimationFrame", "ObserverCallback",
                   "ScheduleLayout", "InvalidateLayout", "ScheduleStyleRecalculation"))
MAX_FRAME = 32 * 1024 * 1024
MAX_INTERVALS = 250000
BUNDLE = "dev.veridis.synthetic"
TIMEOUT = 25
DISCOVERY_TIMEOUT = 60
CLOCK_SAMPLES = 3
CLOCK_LIMIT_MS = 5
DOCUMENT_GUARD = "__vtIOSNativeTraceDocument"
SELECTORS = {"_rpc_reportSetup:": "setup", "_rpc_reportConnectedApplicationList:": "applicationList",
             "_rpc_applicationConnected:": "applicationConnected", "_rpc_applicationUpdated:": "applicationUpdated",
             "_rpc_applicationDisconnected:": "applicationDisconnected", "_rpc_applicationSentListing:": "pageListing",
             "_rpc_forwardGetListing:": "pageListing", "_rpc_applicationSentData:": "applicationData",
             "_rpc_reportConnectedDriverList:": "driverList", "_rpc_reportCurrentState:": "state"}


class TraceError(Exception):
    """A constant reason suitable for the anonymous output report."""


def numeric(value):
    return type(value) in (int, float) and math.isfinite(value)


def simctl_output(*command):
    try:
        result = subprocess.run(["xcrun", "simctl", *command], capture_output=True, text=True, timeout=30)
        return result.stdout if result.returncode == 0 else ""
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return ""


def device_socket(udid):
    for command in (["getenv", udid, "RWI_LISTEN_SOCKET"], ["spawn", udid, "launchctl", "getenv", "RWI_LISTEN_SOCKET"]):
        candidate = Path(simctl_output(*command).strip())
        if candidate.is_absolute() and candidate.name == "com.apple.webinspectord_sim.socket":
            try:
                if stat.S_ISSOCK(candidate.stat().st_mode):
                    return str(candidate)
            except OSError:
                continue
    raise TraceError("simulator-rwi-socket-unavailable")


def native_application(service_listing, bundle):
    # The launchctl call runs inside this UDID only. Match its UIKit label
    # exactly, excluding extension processes whose bundle IDs share a prefix.
    label = re.compile(r"^UIKitApplication:" + re.escape(bundle) + r"(?:\[.*\])?$")
    apps = set()
    for line in service_listing.splitlines():
        fields = line.split(None, 2)
        if len(fields) == 3 and fields[0].isdigit() and label.fullmatch(fields[2]) and int(fields[0]) > 0:
            apps.add("PID:" + fields[0])
    return next(iter(apps)) if len(apps) == 1 else None


class PlistSocket:
    def __init__(self, connection):
        self.socket = connection
        self.buffer = bytearray()

    def send(self, selector, args):
        payload = plistlib.dumps({"__selector": selector, "__argument": args}, fmt=plistlib.FMT_BINARY)
        self.socket.settimeout(12)
        self.socket.sendall(struct.pack(">I", len(payload)) + payload)

    def read(self, timeout):
        until = time.monotonic() + timeout
        while True:
            if len(self.buffer) >= 4:
                size = struct.unpack_from(">I", self.buffer)[0]
                if not 0 < size <= MAX_FRAME:
                    raise TraceError("rwi-frame-size")
                if len(self.buffer) >= size + 4:
                    result = plistlib.loads(self.buffer[4:size + 4])
                    del self.buffer[:size + 4]
                    return result
            remaining = until - time.monotonic()
            if remaining <= 0:
                return None
            self.socket.settimeout(remaining)
            try:
                chunk = self.socket.recv(65536)
            except socket.timeout:
                return None
            if not chunk:
                raise TraceError("rwi-disconnected")
            self.buffer.extend(chunk)


def embedded_url(url):
    return isinstance(url,str) and url.startswith("file:") and url.endswith("/Probe.app/index.html")


class Inspector:
    def __init__(self, wire, timeline):
        self.wire = wire
        self.timeline = timeline
        self.connection = str(uuid.uuid4()).upper()
        self.sender = str(uuid.uuid4()).upper()
        self.app = None
        self.page = None
        self.target = None
        self.apps = {}
        self.listings = {}
        self.received = Counter()
        self.targets = Counter()
        self.listing_queries = 0
        self.id = 0
        self.closed_target = False
        self.scripts = None
        self.reloading = False

    def rpc(self, selector, **args):
        self.wire.send(selector, {"WIRConnectionIdentifierKey": self.connection, **args})

    def route(self, selector, **args):
        self.rpc(selector, WIRApplicationIdentifierKey=self.app, WIRPageIdentifierKey=self.page,
                 WIRSenderKey=self.sender, **args)

    def pump(self, timeout):
        packet = self.wire.read(timeout)
        if packet is None:
            return None
        selector = packet.get("__selector")
        args = packet.get("__argument") or {}
        self.received[SELECTORS.get(selector, "unknown")] += 1
        if selector == "_rpc_reportConnectedApplicationList:":
            for key, info in (args.get("WIRApplicationDictionaryKey") or {}).items():
                if isinstance(info, dict):
                    app = info.get("WIRApplicationIdentifierKey", key)
                    if isinstance(app, str):
                        self.apps.setdefault(app, {}).update(info)
        elif selector in ("_rpc_applicationConnected:", "_rpc_applicationUpdated:"):
            if app := args.get("WIRApplicationIdentifierKey"):
                self.apps.setdefault(app, {}).update(args)
        elif selector == "_rpc_applicationDisconnected:":
            app = args.get("WIRApplicationIdentifierKey")
            self.apps.pop(app, None)
            self.listings.pop(app, None)
            if app is not None and app == self.app:
                self.closed_target = True
        elif selector in ("_rpc_applicationSentListing:", "_rpc_forwardGetListing:"):
            if app := args.get("WIRApplicationIdentifierKey"):
                self.listings[app] = args.get("WIRListingKey", {})
        elif selector == "_rpc_applicationSentData:" and self.app and args.get("WIRApplicationIdentifierKey") == self.app:
            destination = args.get("WIRDestinationKey", self.sender)
            if isinstance(destination, bytes):
                destination = destination.decode("utf-8")
            if destination != self.sender:
                return None
            raw = args.get("WIRMessageDataKey")
            if isinstance(raw, (bytes, str)):
                return self.message(json.loads(raw))
        return None

    def message(self, message):
        method, params = message.get("method"), message.get("params") or {}
        if method == "Target.targetCreated":
            target = params.get("targetInfo") or {}
            kind = target.get("type")
            self.targets[kind if kind in ("page", "frame", "service-worker", "worker") else "unknown"] += 1
            if target.get("type") == "page" and not target.get("isProvisional") and isinstance(target.get("targetId"), str):
                if self.target is not None and self.target != target["targetId"] and not self.reloading:
                    self.closed_target = True
                else:
                    self.target = target["targetId"]
        elif method in ("Target.targetDestroyed", "Target.didCommitProvisionalTarget"):
            if self.target and self.target in (params.get("targetId"), params.get("oldTargetId")):
                replacement = params.get("newTargetId")
                if self.reloading and method == "Target.didCommitProvisionalTarget" and isinstance(replacement, str):
                    self.target = replacement
                else:
                    self.closed_target = True
        elif method == "Target.dispatchMessageFromTarget":
            if params.get("targetId") == self.target:
                nested = json.loads(params["message"])
                nested_method, nested_params = nested.get("method"), nested.get("params") or {}
                self.timeline.event(nested_method, nested_params)
                if self.scripts is not None:
                    if nested_method == "Debugger.globalObjectCleared":
                        self.scripts.clear()
                    elif nested_method == "Debugger.scriptParsed" and len(self.scripts) < 10000:
                        script_id = nested_params.get("scriptId")
                        if isinstance(script_id, str) and len(script_id) <= 128:
                            self.scripts[script_id] = {key: value[:2048] for key in ("url", "sourceURL")
                                                       if isinstance(value := nested_params.get(key), str)}
                return nested
        if isinstance(method, str) and (method.startswith("Timeline.") or method == "Heap.garbageCollected"):
            self.timeline.event(method, params)
        return message

    def until(self, predicate, timeout):
        end = time.monotonic() + timeout
        while not predicate() and time.monotonic() < end:
            self.pump(max(0, end - time.monotonic()))
        return predicate()

    def app_groups(self, bundle, native_app):
        hosts = {app for app, info in self.apps.items() if info.get("WIRApplicationBundleIdentifierKey") == bundle or app == bundle}
        if native_app:
            hosts.add(native_app)
        owners = set(hosts)
        while True:
            more = {app for app, info in self.apps.items() if info.get("WIRHostApplicationIdentifierKey") in owners} - owners
            if not more:
                return hosts, owners - hosts
            owners.update(more)

    def pages(self, apps, *, embedded):
        pages = []
        for app in apps:
            for key, info in self.listings.get(app, {}).items():
                if not isinstance(info, dict) or (embedded and not embedded_url(info.get("WIRURLKey"))):
                    continue
                number = info.get("WIRPageIdentifierKey", key)
                if type(number) is int or (isinstance(number, str) and number.isascii() and number.isdigit() and len(number) <= 10):
                    page = int(number)
                    if 0 < page < 2**32:
                        pages.append((app, page))
        return pages

    def discovery(self, bundle, native_app):
        hosts, proxies = self.app_groups(bundle, native_app)
        return {"receivedSelectors": dict(self.received), "targetTypes": dict(self.targets), "listingQueries": self.listing_queries,
                "appCount": len(self.apps), "mainCount": sum(app in self.apps for app in hosts),
                "proxyCount": sum(bool(info.get("WIRIsApplicationProxyKey")) for info in self.apps.values()),
                "linkedProxyCount": len(proxies), "appListingCount": len(self.listings),
                "mainPageCount": len(self.pages(hosts, embedded=False)), "proxyPageCount": len(self.pages(proxies, embedded=False)),
                "mainEmbeddedCount": len(self.pages(hosts, embedded=True)), "proxyEmbeddedCount": len(self.pages(proxies, embedded=True))}

    def select(self, bundle, native_app=None):
        self.rpc("_rpc_reportIdentifier:")
        self.rpc("_rpc_getConnectedApplications:")
        if native_app:
            self.rpc("_rpc_forwardGetListing:", WIRApplicationIdentifierKey=native_app)
        if not self.until(lambda: bool(self.received), 20):
            print("unparsed bytes",len(self.wire.buffer),flush=True)
            raise TraceError("handshake-no-reply")
        print("inspector handshake",flush=True)
        start = time.monotonic()
        end = start + DISCOVERY_TIMEOUT
        next_listing = 0.0
        next_refresh = start + 0.2
        while time.monotonic() < end:
            hosts, proxies = self.app_groups(bundle, native_app)
            now = time.monotonic()
            if now >= next_refresh:
                self.rpc("_rpc_getConnectedApplications:")
                next_refresh = now + 1
            if now >= next_listing:
                for app in hosts | proxies:
                    self.rpc("_rpc_forwardGetListing:", WIRApplicationIdentifierKey=app)
                    self.listing_queries += 1
                next_listing = now + 0.5
            for apps in (hosts, proxies):
                pages = self.pages(apps, embedded=True)
                if len(pages) > 1:
                    raise TraceError("ambiguous-app-webview")
                if pages:
                    self.app, self.page = pages[0]
                    return
            self.pump(min(0.25, max(0, end - time.monotonic())))
        if not self.received:
            raise TraceError("inspector-no-reply")
        raise TraceError("app-webview-unavailable" if any(app in self.apps or app in self.listings for app in hosts) else "app-not-listed")

    def setup(self):
        self.route("_rpc_forwardSocketSetup:", WIRAutomaticallyPause=False, WIRMessageDataTypeChunkSupportedKey=0)
        if not self.until(lambda: self.target is not None, TIMEOUT):
            raise TraceError("page-target-unavailable")

    def command(self, method, params=None, *, timeout=TIMEOUT):
        if self.closed_target:
            raise TraceError("page-target-changed")
        self.id += 2
        token = self.id
        message = {"id": token, "method": method, "params": params or {}}
        outer = {"id": token - 1, "method": "Target.sendMessageToTarget",
                 "params": {"targetId": self.target, "message": json.dumps(message)}}
        self.route("_rpc_forwardSocketData:", WIRSocketDataKey=json.dumps(outer).encode())
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            if self.closed_target:
                raise TraceError("page-target-changed")
            reply = self.pump(max(0, end - time.monotonic()))
            if not reply:
                continue
            if reply.get("id") in (token - 1, token) and "error" in reply:
                raise TraceError("inspector-command-rejected")
            if reply.get("id") == token:
                return reply.get("result", {})
        raise TraceError("inspector-command-timeout")

    def evaluate(self, expression, *, mute_console=True):
        result = self.command("Runtime.evaluate", {"expression": expression, "returnByValue": True,
                               "doNotPauseOnExceptionsAndMuteConsole": mute_console})
        if result.get("wasThrown"):
            raise TraceError("inspector-evaluation-failed")
        return (result.get("result") or {}).get("value")


def set_clock_document(inspector, guard):
    if inspector.evaluate(f"""(() => {{
        if (window !== window.top || Object.hasOwn(globalThis, {json.dumps(DOCUMENT_GUARD)})) return false;
        Object.defineProperty(globalThis, {json.dumps(guard)}, {{value:[document, performance], configurable:true}});
        Object.defineProperty(globalThis, {json.dumps(DOCUMENT_GUARD)}, {{value:document, configurable:true}});
        return true;
    }})()""") is not True:
        raise TraceError("clock-document-guard-unavailable")


def clear_clock_document(inspector, guard):
    inspector.evaluate(f"""(() => {{
        if (globalThis[{json.dumps(guard)}]?.[0] !== document) return false;
        delete globalThis[{json.dumps(guard)}];
        delete globalThis[{json.dumps(DOCUMENT_GUARD)}];
        return true;
    }})()""")


def anchor_batch(inspector, guard):
    pairs = [["vt-ios-clock-" + uuid.uuid4().hex for _ in range(2)] for _ in range(CLOCK_SAMPLES)]
    labels = [label for pair in pairs for label in pair]
    inspector.timeline.markers.update(dict.fromkeys(labels))
    # Keep console.timeStamp live without subscribing to the Console domain.
    # Markers and performance.now are read in the main page's own JS turn.
    result = inspector.evaluate(f"""(() => {{
        const state = globalThis[{json.dumps(guard)}];
        const same = state?.[0] === document && state?.[1] === performance &&
            globalThis[{json.dumps(DOCUMENT_GUARD)}] === document && window === window.top;
        if (!same) return [false, null, []];
        return [true, performance.timeOrigin, {json.dumps(pairs)}.map(([markLabel, consoleLabel]) => {{
            const time = performance.now();
            let markTime = null;
            try {{
                const mark = performance.mark(markLabel, {{startTime:time}});
                if (mark?.startTime === time) markTime = time;
                performance.clearMarks(markLabel);
            }} catch {{}}
            const before = performance.now();
            console.timeStamp(consoleLabel);
            return [markTime, before, performance.now()];
        }})];
    }})()""", mute_console=False)
    if not (isinstance(result, list) and len(result) == 3 and type(result[0]) is bool and isinstance(result[2], list)):
        raise TraceError("clock-sample-invalid")
    same, origin, samples = result
    if not same:
        for label in labels:
            inspector.timeline.markers.pop(label)
        return False, None, []
    if len(samples) != len(pairs):
        raise TraceError("clock-sample-invalid")
    inspector.until(lambda: all(any(inspector.timeline.markers[label] is not None for label in pair) for pair in pairs), 2)
    anchors = []
    for (mark_label, console_label), sample in zip(pairs, samples):
        mark_stamp = inspector.timeline.markers.pop(mark_label)
        console_stamp = inspector.timeline.markers.pop(console_label)
        if not isinstance(sample, list) or len(sample) != 3:
            continue
        mark, before, after = sample
        if numeric(mark_stamp) and numeric(mark) and mark >= 0:
            anchors.append({"beforeMs": mark, "afterMs": mark, "webkitSeconds": mark_stamp, "method": "user-timing"})
        elif numeric(console_stamp) and numeric(before) and numeric(after) and 0 <= before <= after:
            anchors.append({"beforeMs": before, "afterMs": after, "webkitSeconds": console_stamp, "method": "console-timestamp"})
    return True, origin if numeric(origin) else None, anchors


def align(batches, intervals):
    origin = batches[0][1] if batches else None
    clock = {"status": "insufficient-anchors", "sameDocument": None, "anchors": [], "offsetMs": None, "maxSkewMs": None,
             "durationDeltaMs": None, "elapsedEngineMs": None, "elapsedPageMs": None, "timeOriginDeltaMs": None}
    clock["anchors"] = [{**sample, "edge": edge} for edge, (_, _, samples) in enumerate(batches) for sample in samples]
    if len(batches) != 2:
        return origin, clock, []
    (same_start, origin, starts), (same_end, end_origin, ends) = batches
    clock["sameDocument"] = same_start and same_end
    if not clock["sameDocument"]:
        clock["status"] = "document-changed"
        return origin, clock, []
    if numeric(origin) and numeric(end_origin):
        clock["timeOriginDeltaMs"] = end_origin - origin
    if not starts or not ends:
        return origin, clock, []

    def bracket_width(row):
        return row["afterMs"] - row["beforeMs"]

    # A marker may stall or a timer may be coarsened. Use the tightest bracket
    # at each edge, chosen independently of whether their offsets agree.
    first, last = (min(edge, key=lambda row: (bracket_width(row), row.get("method") != "user-timing")) for edge in (starts, ends))
    elapsed_engine = (last["webkitSeconds"] - first["webkitSeconds"]) * 1000
    elapsed_page = (last["beforeMs"] - first["beforeMs"] + last["afterMs"] - first["afterMs"]) / 2
    drift = elapsed_page - elapsed_engine
    clock.update(elapsedEngineMs=elapsed_engine, elapsedPageMs=elapsed_page, durationDeltaMs=drift)
    if elapsed_engine == 0 and elapsed_page > 0:
        clock["status"] = "stationary-engine-clock"
        return origin, clock, []
    if first["afterMs"] >= last["beforeMs"] or elapsed_engine <= 0:
        clock["status"] = "non-increasing-anchors"
        return origin, clock, []
    bounds = [(row["beforeMs"] - row["webkitSeconds"] * 1000, row["afterMs"] - row["webkitSeconds"] * 1000)
              for row in (first, last)]
    offset = (min(a for a, _ in bounds) + max(b for _, b in bounds)) / 2
    skew = max(max(abs(a - offset), abs(b - offset)) for a, b in bounds)
    clock.update(offsetMs=offset, maxSkewMs=skew)
    if max(bracket_width(first), bracket_width(last)) > CLOCK_LIMIT_MS * 2:
        clock["status"] = "wide-anchor-bracket"
        return origin, clock, []
    if abs(drift) > CLOCK_LIMIT_MS or skew > CLOCK_LIMIT_MS:
        clock["status"] = "clock-drift"
        return origin, clock, []
    clock["status"] = "aligned"
    return origin, clock, sorted((round(first * 1000 + offset, 3), round(last * 1000 + offset, 3), kind, owner)
                                 for first, last, kind, owner in intervals)


class Numeric:
    def __init__(self):
        self.markers={}
        self.events=[]

    def event(self,method,params):
        if method=="Heap.garbageCollected":
            c=params.get('collection') or {}
            a,b=c.get('startTime'),c.get('endTime')
            if numeric(a) and numeric(b):
                self.events.append((a,b,'gc',int(c.get('type')=='full')))
        if method!='Timeline.eventRecorded':
            return
        work=[params.get("record")]
        while work:
            node=work.pop()
            if not isinstance(node,dict):continue
            k=node.get('type')
            a,b=node.get('startTime'),node.get('endTime')
            if k=='TimeStamp' and numeric(a):
                tag=(node.get("data") or {}).get("message")
                if tag in self.markers:self.markers[tag]=a
            if numeric(a) and numeric(b) and b-a>=(.00005 if k in ("Layout","RecalculateStyles","Paint","Composite") else .001) and k in KINDS:
                self.events.append((a,b,k,0))
            work.extend(node.get("children") or [])

def profile(folder, run):
    tick=Numeric()
    uid=(folder/'udid').read_text().strip()
    app=native_application(simctl_output('spawn',uid,'launchctl','list'),BUNDLE)
    print("app listed",bool(app),flush=True)
    con=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM)
    con.settimeout(3)
    con.connect(device_socket(uid))
    print("simulator connected",flush=True)
    r=Inspector(PlistSocket(con),tick)
    r.select(BUNDLE,app)
    print("page selected",flush=True)
    r.setup()
    for cmd in ['Inspector.enable','Page.enable','Timeline.enable']:
        r.command(cmd)
    r.command('Timeline.setInstruments',{'instruments':['Timeline']})
    r.command('Heap.enable')
    r.command('Timeline.start',{'maxCallStackDepth':1})
    guard='__xGapClock'
    set_clock_document(r,guard)
    a=anchor_batch(r,guard)
    run.with_suffix('.ready').touch()
    r.evaluate("window.__xTraced=true")
    print("trace started",flush=True)
    until=time.monotonic()+320
    while time.monotonic()<until and not run.with_suffix('.stop').exists():
        r.pump(0.05)
    print("trace finishing",len(tick.events),flush=True)
    b=anchor_batch(r,guard)
    clear_clock_document(r,guard)
    r.command('Timeline.stop')
    origin,clock,events=align([a,b],tick.events)
    con.close()
    return {'status':clock['status'],'skew':clock['maxSkewMs'],'events':events}

def preflight(uid):
    path=device_socket(uid)
    other=simctl_output("spawn",uid,"launchctl","getenv","RWI_LISTEN_SOCKET").strip()
    print("two simulator sockets agree",path==other)
    def state():
        entries=[s.split() for s in simctl_output("spawn",uid,"launchctl","list").splitlines() if "webinspectord" in s.lower()]
        print("daemon listed/running/exit",[(len(e)>2,e[0].isdigit(),e[1] if e[1].lstrip("-").isdigit() else "?") for e in entries if len(e)>1])
    state()
    with socket.socket(socket.AF_UNIX,socket.SOCK_STREAM) as con:
        con.settimeout(5)
        con.connect(path)
        r=Inspector(PlistSocket(con),Numeric())
        r.rpc("_rpc_reportIdentifier:")
        r.rpc("_rpc_getConnectedApplications:")
        ok=r.until(lambda: bool(r.received),12)
        print("reply",ok,"selector counts",dict(r.received),"buffered bytes",len(r.wire.buffer))
        state()
    return ok

if __name__=='__main__':
    import sys
    if sys.argv[1]=='probe':
        try: ok=preflight(sys.argv[2])
        except Exception as exc:
            print('probe',type(exc).__name__)
            ok=False
        sys.exit(0 if ok else 3)
    dest=Path(sys.argv[1])
    try:
        report=profile(dest.parent,dest)
    except Exception as exc:
        report={'status':str(exc) if isinstance(exc,TraceError) else type(exc).__name__}
    print("trace",report['status'],flush=True)
    dest.write_text(json.dumps(report))
    dest.with_suffix('.ready').touch()
