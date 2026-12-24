"""Two serial simulator HID requests. A receipt is not proof of a touch."""
import asyncio
import json
import logging
from pathlib import Path
import sys
import time


async def drive(client, go, receipt):
    clock = asyncio.get_running_loop().time
    deadline = clock() + 360
    while not go.is_file():
        if clock() >= deadline:
            return 31
        await asyncio.sleep(0.02)
    # The station sends 181 frames at 100ms intervals after the first signal.
    origin = clock()
    # The station writes the Simulator screen point before signalling go.
    # Read once per install so the two gestures use the same start point.
    try:
        x, y = map(int, Path(str(go) + '.xy').read_text(encoding='ascii').split())
    except (OSError, ValueError):
        return 35
    if not (0 <= x < 375 and 0 <= y < 812 - 200):
        return 35
    rows = []
    for index, offset in enumerate((11.20, 16.25)):
        await asyncio.sleep(max(0, origin + offset - clock()))
        if clock() - origin > 17.5:
            break
        start = time.time_ns() // 1_000_000
        try:
            await asyncio.wait_for(client.swipe((x, y), (x, y + 200), duration=0.10, delta=50), 40)
        except asyncio.TimeoutError:
            return 32
        except Exception:
            return 33
        rows.append([index, start, time.time_ns() // 1_000_000])
        receipt.write_text(json.dumps(rows), encoding='utf-8')
    return 0 if rows else 34


async def main(socket, udid, go):
    from idb.common.types import DomainSocketAddress, TargetType
    from idb.grpc.client import Client

    folder = Path(socket).parent
    async with Client.build(DomainSocketAddress(path=socket), logging.getLogger('g16'),
                            exchange_metadata=False) as client:
        target = await asyncio.wait_for(client.describe(), 10)
        if target.udid.lower() != udid.lower() or target.target_type is not TargetType.SIMULATOR:
            return 28
        screen = target.screen_dimensions
        if not screen or (screen.width_points, screen.height_points) != (375, 812):
            return 29
        receipt = folder / 'touches.json'
        receipt.write_text('[]', encoding='utf-8')
        (folder / 'ready').touch()
        return await drive(client, Path(go), receipt)


if __name__ == '__main__':
    try:
        sys.exit(asyncio.run(main(*sys.argv[1:])))
    except Exception:
        sys.exit(30)
