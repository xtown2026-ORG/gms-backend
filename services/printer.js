import net from "net";
import { fileURLToPath } from "url";
import path from "path";
import fs from "fs";
import { PNG } from "pngjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// MOCK PRINTER FOR TESTING (Set to false for real production)
const MOCK_PRINTER = false;

// ESC/POS commands
const ESC = "\x1B";
const GS = "\x1D";

const commands = {
  INIT: ESC + "@",
  CUT: GS + "V" + "\x41" + "\x03",
  FEED_LINES: (n) => ESC + "d" + String.fromCharCode(n),
  SET_ALIGN_LEFT: ESC + "a" + "\x00",
  SET_ALIGN_CENTER: ESC + "a" + "\x01",
  SET_ALIGN_RIGHT: ESC + "a" + "\x02",
  SET_FONT_NORMAL: ESC + "!" + "\x00",
  SET_BOLD_ON: ESC + "E" + "\x01",
  SET_BOLD_OFF: ESC + "E" + "\x00",
  HORIZONTAL_LINE: "-".repeat(48) + "\n",
};

// -------------- SEND COMMAND --------------
const sendCommand = (socket, command) => {
  return new Promise((resolve, reject) => {
    if (Buffer.isBuffer(command)) {
      socket.write(command, (err) => (err ? reject(err) : resolve()));
    } else {
      socket.write(command, "binary", (err) =>
        err ? reject(err) : resolve()
      );
    }
  });
};

// -------------- IMAGE PROCESSOR --------------
const prepareImageBuffer = (pngData) => {
  try {
    const png = PNG.sync.read(pngData);
    const srcWidth = png.width;
    const srcHeight = png.height;

    // Resize logic (Max width 384 for standard 58mm/80mm thermal printers usually safe)
    // QR codes should be readable. 200px is decent.
    const width = 200;
    const height = Math.floor(srcHeight * (width / srcWidth));

    const bytesPerRow = Math.ceil(width / 8);
    const imageBytes = Buffer.alloc(bytesPerRow * height);

    let offset = 0;
    const threshold = 128; // Standard threshold

    for (let y = 0; y < height; y++) {
      const srcY = Math.min(
        srcHeight - 1,
        Math.floor((y + 0.5) * srcHeight / height)
      );

      for (let xByte = 0; xByte < bytesPerRow; xByte++) {
        let byte = 0;

        for (let bit = 0; bit < 8; bit++) {
          const x = xByte * 8 + bit;
          if (x >= width) continue;

          const srcX = Math.min(
            srcWidth - 1,
            Math.floor((x + 0.5) * srcWidth / width)
          );

          const idx = (srcWidth * srcY + srcX) << 2;
          const r = png.data[idx];
          const g = png.data[idx + 1];
          const b = png.data[idx + 2];
          const a = png.data[idx + 3];

          const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
          if (a > 128 && luminance < threshold) byte |= 0x80 >> bit;
        }

        imageBytes[offset++] = byte;
      }
    }

    const xL = bytesPerRow & 0xff;
    const xH = (bytesPerRow >> 8) & 0xff;
    const yL = height & 0xff;
    const yH = (height >> 8) & 0xff;

    const header = Buffer.from([
      0x1d, 0x76, 0x30, 0x00,
      xL, xH, yL, yH,
    ]);

    return Buffer.concat([header, imageBytes]);
  } catch (err) {
    console.error("[Printer] Image prep error:", err.message);
    return null;
  }
};



// -------------- PRINT BILL --------------
export const printBill = async (orderDayBill, unit, order, products, qrBuffer = null) => {
  if (MOCK_PRINTER) {
    console.log(`[MOCK PRINTER] Printing bill for Order ${order.id}`);
    return Promise.resolve(true); // Always succeed in mock mode
  }

  return new Promise((resolve, reject) => {
    if (!unit || !unit.printer_ip || !unit.printer_port) {
      console.error("[Printer] Missing printer configuration:", unit);
      return resolve(false); // Resolve false (soft fail) instead of reject to prevent crashing main flow
    }

    const socket = new net.Socket();
    socket.setTimeout(2000); // Reduce timeout to 2s

    socket.on("connect", async () => {
      try {
        // *** START EXACT AT THE UNIT NAME — NO LOGO ***
        await sendCommand(socket, commands.INIT);

        // Unit name (NO "Powered by XTOWN")
        const unitName = (unit?.name || "")
          .toString()
          .replace(/[^\x20-\x7E]/g, "");

        if (unitName) {
          await sendCommand(socket, commands.SET_ALIGN_CENTER);
          await sendCommand(socket, unitName + "\n");
        }

        // Separator
        await sendCommand(socket, commands.SET_ALIGN_LEFT);
        await sendCommand(socket, commands.HORIZONTAL_LINE);

        // Txn + date
        await sendCommand(socket, commands.SET_ALIGN_CENTER);
        await sendCommand(
          socket,
          `EMP CODE: ${order.emp_code || "N/A"}\n`
        );
        await sendCommand(
          socket,
          `ORD${order.id}  Bill:${orderDayBill.id}\n`
        );
        await sendCommand(
          socket,
          `Date:${new Date(
            
            orderDayBill.bill_date
          ).toLocaleDateString("en-IN")}\n`
        );
        await sendCommand(socket, commands.HORIZONTAL_LINE);



        // DEBUG: Log products array
        console.log(`[Printer] Printing ${products?.length || 0} items for Order ${order.id}`);
        if (products && products.length > 0) {
          console.log('[Printer] First item:', JSON.stringify(products[0]));
        }

        const PAPER_WIDTH = 48;

        if (!products || products.length === 0) {
          // Print a message if no items
          await sendCommand(socket, commands.SET_ALIGN_CENTER);
          await sendCommand(socket, "No items in this order\n");
          await sendCommand(socket, commands.SET_ALIGN_LEFT);
        } else {
          for (const item of products) {
            const product = item.product;
            const name = (product?.name_en || "").replace(/[^\x20-\x7E]/g, "");
            const qty = item.quantity;
            const price = Number(item.total_price || 0).toFixed(2);

            const leftText = `${name} x${qty}`;
            const rightText = price;


            const spaceCount = PAPER_WIDTH - leftText.length - rightText.length;

            if (spaceCount > 0) {
              await sendCommand(
                socket,
                leftText + " ".repeat(spaceCount) + rightText + "\n"
              );
            } else {
              // Wrap long product name
              await sendCommand(socket, leftText + "\n");
              await sendCommand(
                socket,
                " ".repeat(PAPER_WIDTH - rightText.length) + rightText + "\n"
              );
            }
          }
        }


        // Payment mode & Total - Centered
        await sendCommand(socket, commands.SET_ALIGN_CENTER);
        await sendCommand(socket, commands.HORIZONTAL_LINE);

        // Total First
        let total = 0;
        if (products && products.length > 0) {
          for (const i of products) {
            total += Number(i.total_price || 0);
          }
        }
        await sendCommand(socket, `Total: Rs ${total.toFixed(2)}\n`);

        // Payment Mode Second
        const mode =
          {
            UPI: "UPI Payment",
            CASH: "Paid by Cash",
            PENDING: "Pending",
          }[order.payment_mode] || order.payment_mode;

        await sendCommand(socket, `Payment Mode: ${mode}\n`);
        await sendCommand(socket, `Payment Status: ${order.payment_status}\n`);

        await sendCommand(
          socket,
          `Print Time: ${new Date().toLocaleString("en-IN")}\n`
        );

        // Print QR Code if provided
        if (qrBuffer) {
          const escPosQrIds = prepareImageBuffer(qrBuffer);
          if (escPosQrIds) {
            await sendCommand(socket, commands.SET_ALIGN_CENTER);
            await sendCommand(socket, "Scan to Verify\n");
            await sendCommand(socket, escPosQrIds);
          }
        }

        // End (minimal extra space)
        await sendCommand(socket, commands.CUT);

        socket.end();
        resolve(true);
      } catch (err) {
        socket.destroy();
        reject(err);
      }
    });

    socket.on("error", reject);
    socket.on("timeout", () => reject(new Error("Printer timeout")));
    socket.connect(unit.printer_port, unit.printer_ip);
  });
};

// -------------- PING --------------
export const pingPrinter = async (unit) => {
  if (MOCK_PRINTER) {
    console.log(`[MOCK PRINTER] Pinging printer ${unit.printer_ip}`);
    return Promise.resolve(true);
  }

  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    socket.setTimeout(2000);

    socket.on("connect", async () => {
      try {
        await sendCommand(socket, commands.INIT);
        socket.end();
        resolve(true);
      } catch (err) {
        socket.destroy();
        reject(err);
      }
    });

    socket.on("error", reject);
    socket.on("timeout", () =>
      reject(new Error("Printer ping timeout"))
    );

    socket.connect(unit.printer_port, unit.printer_ip);
  });
};
