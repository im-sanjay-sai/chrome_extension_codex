(function storageModule(App) {
  const { storageKeys, defaultProfileId, defaultSettings } = App.constants;

  function now() {
    return new Date().toISOString();
  }

  function makeId(prefix) {
    const random = Math.random().toString(36).slice(2, 10);
    return `${prefix}_${Date.now().toString(36)}_${random}`;
  }

  function defaultProfiles() {
    return [
      {
        id: defaultProfileId,
        name: "Personal",
        values: {
          fullName: "",
          email: "",
          phone: "",
          company: "",
          address: "",
          city: "",
          state: "",
          zip: "",
          website: "",
          username: ""
        },
        customValues: {},
        createdAt: now(),
        updatedAt: now()
      },
      {
        id: "testing",
        name: "Testing",
        values: {
          fullName: "Alex Morgan",
          email: "alex.morgan@example.test",
          phone: "555-0137",
          company: "Northstar Labs",
          address: "123 Market Street",
          city: "San Francisco",
          state: "CA",
          zip: "94105",
          website: "https://example.test",
          username: "alexm"
        },
        customValues: {
          accountId: "TST-1001",
          defaultNote: "Testing autofill behavior."
        },
        createdAt: now(),
        updatedAt: now()
      }
    ];
  }

  async function getMany(keys) {
    return chrome.storage.local.get(keys);
  }

  async function setMany(payload) {
    return chrome.storage.local.set(payload);
  }

  async function getProfiles() {
    const result = await getMany([storageKeys.profiles]);
    const profiles = result[storageKeys.profiles];
    if (Array.isArray(profiles) && profiles.length) return profiles;
    const seeded = defaultProfiles();
    await setMany({ [storageKeys.profiles]: seeded });
    return seeded;
  }

  async function getActiveProfileId() {
    const result = await getMany([storageKeys.activeProfileId]);
    return result[storageKeys.activeProfileId] || defaultProfileId;
  }

  async function setActiveProfileId(profileId) {
    await setMany({ [storageKeys.activeProfileId]: profileId });
  }

  async function getActiveProfile() {
    const [profiles, activeId] = await Promise.all([getProfiles(), getActiveProfileId()]);
    return profiles.find((profile) => profile.id === activeId) || profiles[0];
  }

  async function saveProfile(profile) {
    const profiles = await getProfiles();
    const clean = {
      ...profile,
      values: profile.values || {},
      customValues: profile.customValues || {},
      updatedAt: now()
    };
    const existingIndex = profiles.findIndex((item) => item.id === clean.id);
    if (existingIndex === -1) {
      clean.id = clean.id || makeId("profile");
      clean.createdAt = clean.createdAt || now();
      profiles.push(clean);
    } else {
      profiles[existingIndex] = {
        ...profiles[existingIndex],
        ...clean
      };
    }
    await setMany({ [storageKeys.profiles]: profiles });
    return clean;
  }

  async function createProfile(name = "New Profile") {
    const profile = {
      id: makeId("profile"),
      name,
      values: {},
      customValues: {},
      createdAt: now(),
      updatedAt: now()
    };
    const profiles = await getProfiles();
    profiles.push(profile);
    await setMany({
      [storageKeys.profiles]: profiles,
      [storageKeys.activeProfileId]: profile.id
    });
    return profile;
  }

  async function getRules() {
    const result = await getMany([storageKeys.rules]);
    return Array.isArray(result[storageKeys.rules]) ? result[storageKeys.rules] : [];
  }

  async function getSettings() {
    const result = await getMany([storageKeys.settings]);
    return {
      ...defaultSettings,
      ...(result[storageKeys.settings] || {})
    };
  }

  async function saveSettings(settings) {
    const nextSettings = {
      ...(await getSettings()),
      ...settings,
      updatedAt: now()
    };
    await setMany({ [storageKeys.settings]: nextSettings });
    return nextSettings;
  }

  async function saveRules(rules) {
    await setMany({ [storageKeys.rules]: rules });
    return rules;
  }

  async function addRule(rule) {
    const rules = await getRules();
    const clean = {
      ...rule,
      id: rule.id || makeId("rule"),
      enabled: rule.enabled !== false,
      createdAt: rule.createdAt || now(),
      updatedAt: now()
    };
    rules.push(clean);
    await saveRules(rules);
    return clean;
  }

  async function deleteRule(ruleId) {
    const rules = await getRules();
    const nextRules = rules.filter((rule) => rule.id !== ruleId);
    await saveRules(nextRules);
    return nextRules;
  }

  async function exportAll() {
    const [profiles, activeProfileId, rules, settings] = await Promise.all([
      getProfiles(),
      getActiveProfileId(),
      getRules(),
      getSettings()
    ]);
    return {
      app: "Form Memory",
      version: 1,
      exportedAt: now(),
      profiles,
      activeProfileId,
      rules,
      settings
    };
  }

  async function importAll(payload) {
    if (!payload || !Array.isArray(payload.profiles) || !Array.isArray(payload.rules)) {
      throw new Error("Import file is missing profiles or rules.");
    }
    await setMany({
      [storageKeys.profiles]: payload.profiles,
      [storageKeys.activeProfileId]: payload.activeProfileId || payload.profiles[0]?.id,
      [storageKeys.rules]: payload.rules,
      [storageKeys.settings]: payload.settings || defaultSettings
    });
  }

  App.storage = {
    makeId,
    getProfiles,
    getActiveProfileId,
    setActiveProfileId,
    getActiveProfile,
    saveProfile,
    createProfile,
    getRules,
    saveRules,
    getSettings,
    saveSettings,
    addRule,
    deleteRule,
    exportAll,
    importAll
  };
})(globalThis.ApplyPilot);
