
import net from 'net';

const PRINTER_IP = process.argv[2] || '192.168.1.120';
const PRINTER_PORT = parseInt(process.argv[3] || 9100);

console.log(`Testing connection to Printer at ${PRINTER_IP}:${PRINTER_PORT}...`);

const socket = new net.Socket();
socket.setTimeout(5000);

socket.on('connect', () => {
    console.log('✅ Connection SUCCESSFUL!');
    console.log('Sending test INIT command...');
    socket.write('\x1B@', () => { // ESC @ Init
        console.log('Command sent. Closing connection.');
        socket.end();
        process.exit(0);
    });
});

socket.on('timeout', () => {
    console.error('❌ Connection TIMED OUT (5s).');
    console.error('Possible causes:');
    console.error('1. Printer is OFF.');
    console.error('2. Printer is not connected to the network.');
    console.error('3. IP address is incorrect (Check printer self-test page).');
    console.error('4. Firewall is blocking port 9100.');
    socket.destroy();
    process.exit(1);
});

socket.on('error', (err) => {
    console.error('❌ Connection ERROR:', err.message);
    socket.destroy();
    process.exit(1);
});

socket.connect(PRINTER_PORT, PRINTER_IP);
