(function popupModule(App) {
  const profileFields = App.constants.profileFields;
  const injectedFiles = App.constants.injectedFiles;
  const injectedCss = App.constants.injectedCss;

  const elements = {
    activeProfile: document.getElementById("activeProfile"),
    profileName: document.getElementById("profileName"),
    customValues: document.getElementById("customValues"),
    codexWsUrl: document.getElementById("codexWsUrl"),
    codexModel: document.getElementById("codexModel"),
    smartFillThreshold: document.getElementById("smartFillThreshold"),
    status: document.getElementById("status"),
    rulesList: document.getElementById("rulesList")
  };

  let profiles = [];
  let activeProfile = null;
  let settings = App.constants.defaultSettings;

  function setStatus(message, isError = false) {
    elements.status.textContent = message;
    elements.status.classList.toggle("is-error", isError);
  }

  function parseCustomValues(text) {
    return text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .reduce((values, line) => {
        const separator = line.includes("=") ? "=" : ":";
        const index = line.indexOf(separator);
        if (index === -1) return values;
        const key = line.slice(0, index).trim();
        const value = line.slice(index + 1).trim();
        if (key) values[key] = value;
        return values;
      }, {});
  }

  function serializeCustomValues(values = {}) {
    return Object.entries(values)
      .map(([key, value]) => `${key} = ${value}`)
      .join("\n");
  }

  function readProfileForm() {
    const values = {};
    for (const key of profileFields) {
      values[key] = document.getElementById(key).value.trim();
    }
    return {
      ...activeProfile,
      name: elements.profileName.value.trim() || "Untitled Profile",
      values,
      customValues: parseCustomValues(elements.customValues.value)
    };
  }

  function writeProfileForm(profile) {
    activeProfile = profile;
    elements.profileName.value = profile.name || "";
    for (const key of profileFields) {
      document.getElementById(key).value = profile.values?.[key] || "";
    }
    elements.customValues.value = serializeCustomValues(profile.customValues || {});
  }

  function readSettingsForm() {
    return {
      codexWsUrl:
        elements.codexWsUrl.value.trim() || App.constants.defaultSettings.codexWsUrl,
      codexModel:
        elements.codexModel.value.trim() || App.constants.defaultSettings.codexModel,
      smartFillThreshold:
        Number(elements.smartFillThreshold.value || App.constants.defaultSettings.smartFillThreshold) ||
        App.constants.defaultSettings.smartFillThreshold
    };
  }

  function writeSettingsForm(nextSettings) {
    settings = {
      ...App.constants.defaultSettings,
      ...nextSettings
    };
    elements.codexWsUrl.value = settings.codexWsUrl;
    elements.codexModel.value = settings.codexModel;
    elements.smartFillThreshold.value = String(settings.smartFillThreshold);
  }

  function renderProfileSelect() {
    elements.activeProfile.replaceChildren();
    for (const profile of profiles) {
      const option = document.createElement("option");
      option.value = profile.id;
      option.textContent = profile.name;
      option.selected = profile.id === activeProfile?.id;
      elements.activeProfile.append(option);
    }
  }

  async function refreshRules() {
    const rules = await App.storage.getRules();
    const profileRules = rules.filter((rule) => rule.profileId === activeProfile?.id);
    elements.rulesList.replaceChildren();
    if (!profileRules.length) {
      const empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = "No rules yet. Capture a field on any page.";
      elements.rulesList.append(empty);
      return;
    }
    for (const rule of profileRules.slice().reverse()) {
      const row = document.createElement("div");
      row.className = "rule-item";
      const text = document.createElement("div");
      const title = document.createElement("div");
      title.className = "rule-title";
      title.textContent =
        rule.fingerprint?.accessibleName ||
        rule.fingerprint?.fieldKey ||
        rule.fingerprint?.inputKind ||
        "Saved field";
      const meta = document.createElement("div");
      meta.className = "rule-meta";
      meta.textContent = `${rule.fingerprint?.host || "any host"} -> ${rule.valueSource} ${
        rule.valueKey || rule.fakeType || ""
      }`;
      text.append(title, meta);

      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Delete";
      remove.addEventListener("click", async () => {
        await App.storage.deleteRule(rule.id);
        await refreshRules();
        setStatus("Rule deleted.");
      });

      row.append(text, remove);
      elements.rulesList.append(row);
    }
  }

  async function refresh() {
    [profiles, activeProfile, settings] = await Promise.all([
      App.storage.getProfiles(),
      App.storage.getActiveProfile(),
      App.storage.getSettings()
    ]);
    renderProfileSelect();
    writeProfileForm(activeProfile);
    writeSettingsForm(settings);
    await refreshRules();
  }

  async function saveProfile() {
    const profile = readProfileForm();
    activeProfile = await App.storage.saveProfile(profile);
    profiles = await App.storage.getProfiles();
    renderProfileSelect();
    setStatus("Profile saved locally.");
  }

  async function saveSettings() {
    settings = await App.storage.saveSettings(readSettingsForm());
    writeSettingsForm(settings);
    setStatus("Codex settings saved.");
    return settings;
  }

  async function getActiveTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("No active tab found.");
    if (!/^https?:\/\//.test(tab.url || "")) {
      throw new Error("Open an http or https page first.");
    }
    return tab;
  }

  async function ensureInjected(tabId, target) {
    for (const file of injectedCss) {
      await chrome.scripting.insertCSS({ target, files: [file] }).catch(() => {});
    }
    for (const file of injectedFiles) {
      await chrome.scripting.executeScript({ target, files: [file] });
    }
  }

  async function runPageCommand(command, payload = null, options = {}) {
    await saveProfile();
    const tab = await getActiveTab();
    const allFrames = { tabId: tab.id, allFrames: true };
    const topFrame = { tabId: tab.id };
    const preferredTarget = options.allFrames === false ? topFrame : allFrames;
    try {
      await ensureInjected(tab.id, preferredTarget);
    } catch (_error) {
      await ensureInjected(tab.id, topFrame);
    }
    const execute = (target) =>
      chrome.scripting.executeScript({
        target,
        args: [command, payload],
        func: async (requestedCommand, requestedPayload) => {
          if (!window.FormMemoryContent) return { ok: false, reason: "not_loaded" };
          return window.FormMemoryContent.handleCommand(requestedCommand, requestedPayload);
        }
      });
    let results;
    try {
      results = await execute(preferredTarget);
    } catch (_error) {
      results = await execute(topFrame);
    }
    return results.map((result) => result.result).filter(Boolean);
  }

  async function runSmartFill() {
    await saveProfile();
    await saveSettings();
    setStatus("Reading fields from current page...");

    const [payload] = await runPageCommand("smartPayload", null, { allFrames: false });
    if (!payload?.ok || !payload.fields?.length) {
      throw new Error("No visible fields found on the page.");
    }

    setStatus(`Asking Codex to plan ${payload.fields.length} field(s)...`);
    const plan = await App.codexClient.generateFillPlan({
      settings,
      profile: activeProfile,
      page: payload.page,
      fields: payload.fields
    });

    const threshold = Number(settings.smartFillThreshold) || App.constants.defaultSettings.smartFillThreshold;
    const filteredPlan = {
      fills: plan.fills.filter((fill) => Number(fill.confidence || 0) >= threshold)
    };

    const [preview] = await runPageCommand("smartPreview", filteredPlan, { allFrames: false });
    setStatus(`Codex preview opened for ${preview?.matches || 0} smart fill(s).`);
  }

  document.getElementById("saveProfile").addEventListener("click", () => {
    saveProfile().catch((error) => setStatus(error.message, true));
  });

  document.getElementById("newProfile").addEventListener("click", async () => {
    try {
      const name = prompt("Profile name", "New Profile");
      if (!name) return;
      activeProfile = await App.storage.createProfile(name);
      await refresh();
      setStatus("Profile created.");
    } catch (error) {
      setStatus(error.message, true);
    }
  });

  elements.activeProfile.addEventListener("change", async () => {
    await App.storage.setActiveProfileId(elements.activeProfile.value);
    await refresh();
    setStatus("Active profile changed.");
  });

  document.getElementById("captureField").addEventListener("click", async () => {
    try {
      await runPageCommand("capture");
      setStatus("Capture mode started on the page.");
    } catch (error) {
      setStatus(error.message, true);
    }
  });

  document.getElementById("runAutofill").addEventListener("click", async () => {
    try {
      const results = await runPageCommand("run");
      const total = results.reduce((sum, result) => sum + (result.matches || 0), 0);
      setStatus(`Preview opened for ${total} match(es).`);
    } catch (error) {
      setStatus(error.message, true);
    }
  });

  document.getElementById("smartFill").addEventListener("click", async () => {
    try {
      await runSmartFill();
    } catch (error) {
      setStatus(error.message, true);
    }
  });

  document.getElementById("previewMatches").addEventListener("click", async () => {
    try {
      const results = await runPageCommand("scan");
      const fields = results.reduce((sum, result) => sum + (result.fields || 0), 0);
      const matches = results.reduce((sum, result) => sum + (result.matches || 0), 0);
      setStatus(`${matches} saved match(es) across ${fields} field(s).`);
    } catch (error) {
      setStatus(error.message, true);
    }
  });

  document.getElementById("clearRules").addEventListener("click", async () => {
    if (!confirm("Delete rules for the active profile?")) return;
    const rules = await App.storage.getRules();
    await App.storage.saveRules(rules.filter((rule) => rule.profileId !== activeProfile.id));
    await refreshRules();
    setStatus("Rules cleared for active profile.");
  });

  document.getElementById("saveSettings").addEventListener("click", () => {
    saveSettings().catch((error) => setStatus(error.message, true));
  });

  document.getElementById("checkCodex").addEventListener("click", async () => {
    try {
      await saveSettings();
      const result = await App.codexClient.readAccount(settings);
      const account = result.account;
      if (!account) {
        setStatus("Codex app-server is reachable, but not logged in.", true);
        return;
      }
      const label = account.email || account.type || "logged in";
      setStatus(`Codex is connected: ${label}.`);
    } catch (error) {
      setStatus(error.message, true);
    }
  });

  document.getElementById("startCodexLogin").addEventListener("click", async () => {
    try {
      await saveSettings();
      const result = await App.codexClient.startBrowserLogin(settings);
      if (result.authUrl) {
        setStatus("OAuth tab opened. Finish login there, then click Check.");
      } else {
        setStatus("Codex login started.");
      }
    } catch (error) {
      setStatus(error.message, true);
    }
  });

  document.getElementById("exportData").addEventListener("click", async () => {
    try {
      await saveProfile();
      const payload = await App.storage.exportAll();
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json"
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "form-memory-backup.json";
      link.click();
      URL.revokeObjectURL(url);
      setStatus("Data exported.");
    } catch (error) {
      setStatus(error.message, true);
    }
  });

  document.getElementById("importData").addEventListener("change", async (event) => {
    const [file] = event.target.files || [];
    if (!file) return;
    try {
      await App.storage.importAll(JSON.parse(await file.text()));
      await refresh();
      setStatus("Data imported.");
    } catch (error) {
      setStatus(`Import failed: ${error.message}`, true);
    } finally {
      event.target.value = "";
    }
  });

  refresh()
    .then(() => setStatus("Ready. Capture a field to teach the extension."))
    .catch((error) => setStatus(error.message, true));
})(globalThis.ApplyPilot);
