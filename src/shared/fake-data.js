(function fakeDataModule(App) {
  const firstNames = ["Alex", "Jordan", "Taylor", "Morgan", "Casey", "Riley", "Sam"];
  const lastNames = ["Parker", "Reed", "Morgan", "Chen", "Patel", "Rivera", "Stone"];
  const companies = ["Northstar Labs", "Cedar Systems", "Bluepeak Studio", "VectorWorks"];
  const streets = ["123 Market Street", "45 Mission Road", "800 Lake Avenue", "9 Pine Lane"];
  const cities = ["San Francisco", "Austin", "Seattle", "Denver", "New York"];
  const states = ["CA", "TX", "WA", "CO", "NY"];

  function pick(list, seed = "") {
    const source = String(seed || Math.random());
    let hash = 0;
    for (let index = 0; index < source.length; index += 1) {
      hash = (hash * 31 + source.charCodeAt(index)) >>> 0;
    }
    return list[hash % list.length];
  }

  function randomDigits(length, seed) {
    let value = "";
    const source = String(seed || Date.now());
    for (let index = 0; index < length; index += 1) {
      const code = source.charCodeAt(index % source.length) || 7;
      value += String((code + index * 3) % 10);
    }
    return value;
  }

  function generate(type, seed) {
    const firstName = pick(firstNames, `${seed}:first`);
    const lastName = pick(lastNames, `${seed}:last`);
    const valueMap = {
      fullName: `${firstName} ${lastName}`,
      firstName,
      lastName,
      email: `${firstName}.${lastName}@example.test`.toLowerCase(),
      phone: `555-${randomDigits(4, seed)}`,
      company: pick(companies, seed),
      address: pick(streets, seed),
      city: pick(cities, seed),
      state: pick(states, seed),
      zip: randomDigits(5, seed),
      website: "https://example.test",
      shortText: "Sample response",
      longText: "This is a realistic sample response for testing form behavior.",
      number: randomDigits(2, seed),
      date: "2026-01-20"
    };
    return valueMap[type] || valueMap.shortText;
  }

  App.fakeData = { generate };
})(globalThis.ApplyPilot);
