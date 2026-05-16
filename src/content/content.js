(function contentModule(App) {
  if (window.FormMemoryContent?.version === "0.2.0") return;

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

  function pageContext() {
    return {
      url: location.href,
      host: location.host,
      path: location.pathname,
      title: document.title,
      headings: [...document.querySelectorAll("h1,h2,h3")]
        .map((node) => App.dom.normalize(node.innerText || node.textContent || ""))
        .filter(Boolean)
        .slice(0, 12)
    };
  }

  function fieldCurrentValue(element) {
    const kind = App.dom.inputKind(element);
    if (kind === "checkbox" || kind === "radio") return element.checked ? element.value || "checked" : "";
    if (kind === "select") {
      return [...element.selectedOptions]
        .map((option) => option.textContent || option.value || "")
        .join(", ");
    }
    if (element.isContentEditable) return element.textContent || "";
    return element.value || "";
  }

  function smartFieldPayload(element, index) {
    const fingerprint = App.dom.fingerprint(element);
    return {
      fieldId: `field_${index}`,
      label: fingerprint.accessibleName || fingerprint.fieldKey || "(unlabeled field)",
      inputKind: fingerprint.inputKind,
      fieldKey: fingerprint.fieldKey,
      placeholder: fingerprint.placeholder,
      optionTexts: fingerprint.optionTexts || [],
      currentValue: fieldCurrentValue(element).slice(0, 300),
      required: Boolean(element.required || element.getAttribute("aria-required") === "true"),
      fingerprint
    };
  }

  function collectSmartPayload() {
    const fields = App.dom.usableFields().map(smartFieldPayload);
    return {
      ok: true,
      page: pageContext(),
      fields
    };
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

  function showPreviewMatches({
    title,
    subtitle,
    matches,
    emptyText = "No fields matched."
  }) {
    closeAll();
    const { body, note, actions } = modal(
      "fm-preview-modal",
      title,
      subtitle
    );

    if (!matches.length) {
      const empty = document.createElement("p");
      empty.textContent = emptyText;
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

  async function previewAutofill() {
    const { matches } = await getPageMatches();
    return showPreviewMatches({
      title: "Autofill Preview",
      subtitle: `${matches.length} saved rule match(es) on this page`,
      matches,
      emptyText: "No saved rules matched this page. Use Capture Field first."
    });
  }

  function previewSmartPlan(plan = {}) {
    const fields = App.dom.usableFields();
    const byId = new Map(fields.map((element, index) => [`field_${index}`, element]));
    const fills = Array.isArray(plan.fills) ? plan.fills : [];
    const matches = fills
      .map((fill) => {
        const element = byId.get(fill.fieldId);
        if (!element) return null;
        const fingerprint = App.dom.fingerprint(element);
        return {
          id: fill.fieldId,
          element,
          fingerprint,
          rule: { valueSource: "codex" },
          score: Math.max(0, Math.min(100, Number(fill.confidence || 0))),
          value: String(fill.value || ""),
          label: fingerprint.accessibleName || fingerprint.fieldKey || "(unlabeled field)",
          inputKind: fingerprint.inputKind,
          reason: fill.reason || "Codex inferred match"
        };
      })
      .filter((match) => match && match.value);

    return showPreviewMatches({
      title: "Codex Smart Fill",
      subtitle: `${matches.length} Codex planned fill(s) on this page`,
      matches,
      emptyText: "Codex did not return any confident fills for this page."
    });
  }

  async function scanPage() {
    const { fields, matches } = await getPageMatches();
    return {
      ok: true,
      fields: fields.length,
      matches: matches.length
    };
  }

  async function handleCommand(command, payload = null) {
    if (command === "capture") return startCapture();
    if (command === "preview" || command === "run") return previewAutofill();
    if (command === "smartPayload") return collectSmartPayload();
    if (command === "smartPreview") return previewSmartPlan(payload);
    if (command === "scan") return scanPage();
    return { ok: false, reason: "unknown_command" };
  }

  window.FormMemoryContent = { version: "0.2.0", handleCommand };
})(globalThis.ApplyPilot);
