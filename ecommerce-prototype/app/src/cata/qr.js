import qrcode from "qrcode-generator";

const QUIET = 4;

export function qrModules(value) {
  const qr = qrcode(0, "M");
  qr.addData(value);
  qr.make();
  const count = qr.getModuleCount();
  const size = count + QUIET * 2;
  const dark = (row, col) => {
    const r = row - QUIET;
    const c = col - QUIET;
    return r >= 0 && c >= 0 && r < count && c < count && qr.isDark(r, c);
  };
  return { size, dark };
}
