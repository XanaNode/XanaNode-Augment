const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("xananodeAugment", {
  apiBaseUrl: process.env.XN_AUGMENT_API_BASE_URL || null,
  isDesktop: true,
});