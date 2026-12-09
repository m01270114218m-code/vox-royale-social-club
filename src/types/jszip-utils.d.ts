declare module "jszip-utils" {
  const JSZipUtils: {
    getBinaryContent: (url: string, callback: (error: Error | null, data?: ArrayBuffer) => void) => void;
  };
  export default JSZipUtils;
}
