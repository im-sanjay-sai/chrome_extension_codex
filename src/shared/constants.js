(function constantsModule(App) {
  App.constants = {
    storageKeys: {
      profiles: "formMemory.profiles",
      activeProfileId: "formMemory.activeProfileId",
      rules: "formMemory.rules",
      settings: "formMemory.settings"
    },
    defaultProfileId: "personal",
    matchThreshold: 58,
    injectedFiles: [
      "src/shared/namespace.js",
      "src/shared/constants.js",
      "src/shared/storage.js",
      "src/shared/fake-data.js",
      "src/shared/dom-signature.js",
      "src/shared/fill-engine.js",
      "src/content/content.js"
    ],
    injectedCss: ["src/content/content.css"],
    profileFields: [
      "fullName",
      "email",
      "phone",
      "company",
      "address",
      "city",
      "state",
      "zip",
      "website",
      "username"
    ],
    fakeTypes: [
      "fullName",
      "firstName",
      "lastName",
      "email",
      "phone",
      "company",
      "address",
      "city",
      "state",
      "zip",
      "website",
      "shortText",
      "longText",
      "number",
      "date"
    ]
  };
})(globalThis.ApplyPilot);
