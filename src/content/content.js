(function contentModule(App) {
  if (window.FormMemoryContent?.version === "0.1.0") return;

  const state = {
    captureActive: false,
    hovered: null
  };

  function removeElement(id) {
    document.getElementById(id)?.remove();
  }

  function closeAll() {
    removeElement("fm-capture-toolbar");
    removeElement("fm-capture-modal");
    removeElement("fm-preview-modal");
    if (state.hovered) state.hovered.classList.remove("fm-field-hover");
    state.hovered = null;
    state.captureActive = false;
    document.removeEventListener("mouseover", onMouseOver, true);
    document.removeEventListener("click", onCaptureClick, true);
    document.removeEventListener("keydown", onKeyDown, true);
  }

  function toolbar() {
    removeElement("fm-capture-toolbar");
    const bar = document.createElement("div");
    bar.id = "fm-capture-toolbar";
    bar.className = "fm-toolbar";
    const textWrap = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = "Capture mode";
    const subtitle = document.createElement("span");
    subtitle.textContent = "Click a form field to save a replay rule.";
    textWrap.append(title, subtitle);
    bar.append(textWrap);
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", closeAll);
    bar.append(cancel);
    document.documentElement.append(bar);
  }

  function onMouseOver(event) {
    const field = event.target.closest?.("input, textarea, select, [contenteditable='true']");
    if (state.hovered && state.hovered !== field) state.hovered.classList.remove("fm-field-hover");
    state.hovered = field || null;
    if (field) field.classList.add("fm-field-hover");
  }

  function onKeyDown(event) {
    if (event.key === "Escape") closeAll();
  }

  function fieldOptions(profile) {
    const values = Object.keys(profile.values || {});
    const custom = Object.keys(profile.customValues || {});
    return [...values, ...custom].sort();
  }

  function replaceOptions(node, options) {
    node.replaceChildren();
    for (const optionValue of options) {
      const option = document.createElement("option");
      option.value = optionValue;
      option.textContent = optionValue;
      node.append(option);
    }
  }

  function label(text, child) {
    const node = document.createElement("label");
    node.className = "fm-field";
    node.textContent = text;
    node.append(child);
    return node;
  }

  function select(options, value = "") {
    const node = document.createElement("select");
    for (const optionValue of options) {
      const option = document.createElement("option");
      option.value = optionValue;
      option.textContent = optionValue;
      option.selected = optionValue === value;
      node.append(option);
    }
    return node;
  }

  function input(value = "") {
    const node = document.createElement("input");
    node.value = value;
    return node;
  }

  function modal(id, title, subtitle) {
    removeElement(id);
    const root = document.createElement("div");
    root.id = id;
    root.className = "fm-modal";

    const backdrop = document.createElement("div");
    backdrop.className = "fm-backdrop";
    backdrop.addEventListener("click", closeAll);

    const dialog = document.createElement("section");
    dialog.className = "fm-dialog";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");

    const header = document.createElement("header");
    const titleWrap = document.createElement("div");
    const heading = document.createElement("h2");
    heading.textContent = title;
    const caption = document.createElement("p");
    caption.textContent = subtitle;
    titleWrap.append(heading, caption);
    header.append(titleWrap);
    dialog.append(header);

    const body = document.createElement("div");
    body.className = "fm-body";
    dialog.append(body);

    const footer = document.createElement("footer");
    const note = document.createElement("span");
    note.className = "fm-muted";
    footer.append(note);
    const actions = document.createElement("div");
    actions.className = "fm-actions";
    footer.append(actions);
    dialog.append(footer);

    root.append(backdrop, dialog);
    document.documentElement.append(root);
    return { root, body, note, actions };
  }

  async function showCaptureModal(element) {
    state.captureActive = false;
    if (state.hovered) state.hovered.classList.remove("fm-field-hover");
    removeElement("fm-capture-toolbar");

    const [profile, profiles] = await Promise.all([
      App.storage.getActiveProfile(),
      App.storage.getProfiles()
    ]);
    const fingerprint = App.dom.fingerprint(element);
    const profileKeys = fieldOptions(profile);
    const { body, note, actions } = modal(
      "fm-capture-modal",
      "Save Autofill Rule",
      fingerprint.accessibleName || fingerprint.fieldKey || "Unlabeled field"
    );

    const sourceSelect = select(["profile", "static", "fake"], "profile");
    const profileSelect = select(profileKeys.length ? profileKeys : ["fullName"], profileKeys[0]);
    const staticInput = input("");
    const fakeSelect = select(App.constants.fakeTypes, "shortText");

    const profilePicker = select(profiles.map((item) => item.id), profile.id);
    [...profilePicker.options].forEach((option) => {
      const found = profiles.find((item) => item.id === option.value);
      option.textContent = found?.name || option.value;
    });
    profilePicker.addEventListener("change", () => {
      const selected = profiles.find((item) => item.id === profilePicker.value) || profile;
      replaceOptions(profileSelect, fieldOptions(selected));
    });

    const detail = document.createElement("div");
    detail.className = "fm-grid";
    detail.append(
      label("Profile", profilePicker),
      label("Value source", sourceSelect),
      label("Profile key", profileSelect),
      label("Static value", staticInput),
      label("Fake value type", fakeSelect)
    );
    body.append(detail);

    const fingerprintBox = document.createElement("textarea");
    fingerprintBox.rows = 7;
    fingerprintBox.readOnly = true;
    fingerprintBox.value = JSON.stringify(fingerprint, null, 2);
    body.append(label("Captured fingerprint", fingerprintBox));

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "fm-button";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", closeAll);

    const save = document.createElement("button");
    save.type = "button";
    save.className = "fm-button fm-button-primary";
    save.textContent = "Save rule";
    save.addEventListener("click", async () => {
      const valueSource = sourceSelect.value;
      const rule = {
        profileId: profilePicker.value,
        scope: {
          host: fingerprint.host,
          pathPattern: fingerprint.pathPattern
        },
        fingerprint,
        valueSource,
        valueKey: valueSource === "profile" ? profileSelect.value : "",
        staticValue: valueSource === "static" ? staticInput.value : "",
        fakeType: valueSource === "fake" ? fakeSelect.value : "",
        fillStrategy: App.dom.inputKind(element),
        enabled: true
      };
      await App.storage.addRule(rule);
      note.textContent = "Rule saved.";
      setTimeout(closeAll, 650);
    });

    actions.append(cancel, save);
  }

  function onCaptureClick(event) {
    if (!state.captureActive) return;
    const field = event.target.closest?.("input, textarea, select, [contenteditable='true']");
    if (!field) return;
    if (App.dom.inputKind(field) === "password") return;
    event.preventDefault();
    event.stopPropagation();
    showCaptureModal(field);
  }

  function startCapture() {
    closeAll();
    state.captureActive = true;
    toolbar();
    document.addEventListener("mouseover", onMouseOver, true);
    document.addEventListener("click", onCaptureClick, true);
    document.addEventListener("keydown", onKeyDown, true);
    return { ok: true, mode: "capture" };
  }

  async function getPageMatches() {
    const [profile, allRules] = await Promise.all([
      App.storage.getActiveProfile(),
      App.storage.getRules()
    ]);
    const rules = allRules.filter((rule) => rule.profileId === profile.id || rule.profileId === "*");
    const fields = App.dom.usableFields();
    return {
      profile,
      fields,
      matches: App.fillEngine.findMatches({ fields, rules, profile })
    };
  }

  async function previewAutofill() {
    closeAll();
    const { matches } = await getPageMatches();
    const { body, note, actions } = modal(
      "fm-preview-modal",
      "Autofill Preview",
      `${matches.length} saved rule match(es) on this page`
    );

    if (!matches.length) {
      const empty = document.createElement("p");
      empty.textContent = "No saved rules matched this page. Use Capture Field first.";
      body.append(empty);
    } else {
      const table = document.createElement("table");
      table.className = "fm-table";
      const thead = document.createElement("thead");
      const headerRow = document.createElement("tr");
      ["", "Field", "Value", "Score", "Source"].forEach((headingText) => {
        const heading = document.createElement("th");
        heading.textContent = headingText;
        headerRow.append(heading);
      });
      thead.append(headerRow);
      table.append(thead);
      const tbody = document.createElement("tbody");
      matches.forEach((match, index) => {
        const row = document.createElement("tr");
        const checkCell = document.createElement("td");
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = true;
        checkbox.dataset.index = String(index);
        checkCell.append(checkbox);
        const labelCell = document.createElement("td");
        labelCell.textContent = match.label;
        const valueCell = document.createElement("td");
        valueCell.className = "fm-value";
        valueCell.textContent = match.value;
        const scoreCell = document.createElement("td");
        const score = document.createElement("span");
        score.className = "fm-pill";
        score.textContent = `${match.score}%`;
        scoreCell.append(score);
        const sourceCell = document.createElement("td");
        sourceCell.textContent = match.rule.valueSource;
        row.append(checkCell, labelCell, valueCell, scoreCell, sourceCell);
        tbody.append(row);
      });
      table.append(tbody);
      body.append(table);
    }

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "fm-button";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", closeAll);

    const fill = document.createElement("button");
    fill.type = "button";
    fill.className = "fm-button fm-button-primary";
    fill.textContent = "Fill selected";
    fill.addEventListener("click", () => {
      const selected = [...body.querySelectorAll("input[type='checkbox']:checked")]
        .map((item) => matches[Number(item.dataset.index)])
        .filter(Boolean);
      let count = 0;
      for (const match of selected) {
        if (App.fillEngine.fillElement(match.element, match.value)) count += 1;
      }
      note.textContent = `${count} field(s) filled. Review before submitting.`;
      setTimeout(closeAll, 900);
    });

    actions.append(cancel, fill);
    return {
      ok: true,
      matches: matches.length
    };
  }

  async function scanPage() {
    const { fields, matches } = await getPageMatches();
    return {
      ok: true,
      fields: fields.length,
      matches: matches.length
    };
  }

  async function handleCommand(command) {
    if (command === "capture") return startCapture();
    if (command === "preview" || command === "run") return previewAutofill();
    if (command === "scan") return scanPage();
    return { ok: false, reason: "unknown_command" };
  }

  window.FormMemoryContent = { version: "0.1.0", handleCommand };
})(globalThis.ApplyPilot);
