declare module "qr.js" {
  interface QRCode {
    modules: boolean[][];
    getModuleCount(): number;
  }
  function qrcode(data: string, opt?: { typeNumber?: number; errorCorrectLevel?: number }): QRCode;
  namespace qrcode {
    const ErrorCorrectLevel: { L: 1; M: 0; Q: 3; H: 2 };
  }
  export = qrcode;
}
