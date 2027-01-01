// Wasmer's embedded WASM loader calls Buffer.from(data, "base64") in browsers.
export const Buffer = {
  from(data, encoding) {
    if (encoding !== "base64") throw Error("Unexpected runtime encoding");
    return Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
  }
};
