import net from 'node:net';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
const rpcLimit=1048576;
export function callPilot(socketPath, method, params) {
    const wire = JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) + '\n';
    if (Buffer.byteLength(wire) > rpcLimit) throw Error('pilot-request-too-large');
    return new Promise((resolve, reject) => {
        const connection = net.createConnection(socketPath);
        let response = '';
        const timer = setTimeout(() => finish(Error('pilot-timeout')), 14000);
        function finish(error, value) {
            clearTimeout(timer);
            connection.destroy();
            if (error) reject(error);
            else resolve(value);
        }
        connection.setEncoding('utf8');
        connection.once('connect', () => connection.write(wire));
        connection.once('error', error => finish(error));
        connection.once('end', () => finish(Error('pilot-closed-before-reply')));
        connection.on('data', chunk => {
            response += chunk;
            if (response.length > rpcLimit * 4) return finish(Error('pilot-response-too-large'));
            const lineEnd = response.indexOf('\n');
            if (lineEnd < 0) return;
            try {
                const reply = JSON.parse(response.slice(0, lineEnd));
                assert.equal(reply.jsonrpc, '2.0');
                assert.equal(reply.id, 1);
                if (reply.error) {
                    const error = Error(String(reply.error.message));
                    error.rpcCode = reply.error.code;
                    return finish(error);
                }
                finish(null, reply.result);
            } catch (error) {
                finish(error);
            }
        });
    });
}
