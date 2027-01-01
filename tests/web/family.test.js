"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadApp, tick } = require("./load-app.js");

const $ = (app, id) => app.document.getElementById(id);

function makeChild(overrides = {}) {
  return {
    user_id: "student-1",
    name: "Test Student",
    preferred_language: "English",
    school: "Test School",
    date_of_birth: "2015-06-15",
    exam_date: null,
    parent_consent_given: false,
    parent_consent_date: null,
    ...overrides,
  };
}

async function setup(children) {
  const state = { children: children.map((child) => ({ ...child })) };
  const consentCalls = [];

  const routes = {
    "POST /auth/login": () => ({
      access_token: "test-access-token",
      refresh_token: "test-refresh-token",
      expires_in: 900,
      refresh_expires_in: 3600,
    }),
    "GET /auth/me": () => ({
      id: "parent-1",
      full_name: "Test Parent",
      email: "parent@example.com",
      role: "parent",
    }),
    "GET /profiles/parent/me": () => ({
      name: "Test Parent",
      phone: null,
    }),
    "GET /family/children": () => state.children,
    "GET /curriculum/grades": () => ({
      items: [{ id: "grade-1", name: "Grade 5" }],
      pages: 1,
      page: 1,
    }),
    "POST /family/children/student-1/consent": ({ body }) => {
      consentCalls.push(body);
      state.children[0].parent_consent_given = true;
      state.children[0].parent_consent_date = "2027-01-01";
      return {
        student_id: "student-1",
        consent_given: true,
        consent_date: "2027-01-01",
      };
    },
  };

  const app = await loadApp(routes);
  app.document.getElementById("loginEmail").value = "parent@example.com";
  app.document.getElementById("loginPassword").value = "password123";
  app.document.getElementById("loginForm").dispatchEvent(
    new app.window.Event("submit", { cancelable: true }),
  );

  await tick(120);
  return { app, state, consentCalls };
}

test("a minor without consent can be granted parental consent", async () => {
  const { app, consentCalls } = await setup([makeChild()]);

  assert.equal(app.document.querySelectorAll(".consent-btn").length, 1);
  assert.match($ (app, "childrenList").textContent, /Grade: Grade 5/);

  app.document.querySelector(".consent-btn").click();
  await tick(100);

  assert.deepEqual(consentCalls, [{ consent_given: true }]);
  assert.match($ (app, "childrenList").textContent, /Consent saved 2027-01-01/);
  assert.equal(app.document.querySelectorAll(".consent-btn").length, 0);
  app.window.close();
});

test("an adult does not need parental consent, even if stale consent fields exist", async () => {
  const { app, consentCalls } = await setup([
    makeChild({
      date_of_birth: "2000-01-01",
      parent_consent_given: true,
      parent_consent_date: "2026-12-01",
    }),
  ]);

  assert.match($ (app, "childrenList").textContent, /Consent not required \(18\+\)/);
  assert.equal(app.document.querySelectorAll(".consent-btn").length, 0);
  assert.deepEqual(consentCalls, []);
  app.window.close();
});

test("a minor with recorded consent sees its recorded date", async () => {
  const { app } = await setup([
    makeChild({
      parent_consent_given: true,
      parent_consent_date: "2026-12-20",
    }),
  ]);

  assert.match($ (app, "childrenList").textContent, /Consent saved 2026-12-20/);
  assert.equal(app.document.querySelectorAll(".consent-btn").length, 0);
  app.window.close();
});

test("missing date of birth blocks consent actions", async () => {
  const { app, consentCalls } = await setup([
    makeChild({ date_of_birth: null }),
  ]);

  assert.match($ (app, "childrenList").textContent, /Valid date of birth required/);
  assert.equal(app.document.querySelectorAll(".consent-btn").length, 0);
  assert.deepEqual(consentCalls, []);
  app.window.close();
});

test("invalid calendar dates are not treated as adult dates", async () => {
  const { app, consentCalls } = await setup([
    makeChild({ date_of_birth: "2015-02-30" }),
  ]);

  assert.match($ (app, "childrenList").textContent, /Valid date of birth required/);
  assert.equal(app.document.querySelectorAll(".consent-btn").length, 0);
  assert.deepEqual(consentCalls, []);
  app.window.close();
});

test("future dates of birth are not treated as minors or adults", async () => {
  const { app, consentCalls } = await setup([
    makeChild({ date_of_birth: "2999-01-01" }),
  ]);

  assert.match($ (app, "childrenList").textContent, /Valid date of birth required/);
  assert.equal(app.document.querySelectorAll(".consent-btn").length, 0);
  assert.deepEqual(consentCalls, []);
  app.window.close();
});
