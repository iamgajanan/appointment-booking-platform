import { access, readFile } from "node:fs/promises";

const checks = [];
const check = (name, condition, details) => checks.push({ name, condition, details });
const read = (path) => readFile(path, "utf8");
const exists = async (path) => {
  try { await access(path); return true; } catch { return false; }
};

const dashboard = await read("app/dashboard/dashboard-client.tsx");
const shell = await read("components/dashboard/business-shell.tsx") + await read("components/dashboard/app-shell.tsx");
const admin = await read("components/admin/client-form.tsx") + await read("components/admin/new-clients.tsx") + await read("components/dashboard/ui.tsx");

// 10A: Responsive dashboard and business navigation coverage.
check("10A dashboard uses responsive layout classes", /sm:|md:|lg:|xl:/.test(dashboard), "Dashboard must include responsive breakpoints.");
check("10A business cards use responsive grid", /grid gap-5 md:grid-cols-2 xl:grid-cols-3/.test(admin), "Business cards must collapse and expand across viewport widths.");
check("10A dashboard content has mobile-safe horizontal padding", /px-6/.test(dashboard), "Dashboard content must retain mobile-safe horizontal spacing.");
check("10A dashboard exposes core business routes", ["/settings", "/hours", "/services", "/calendar", "/appointments", "/customers", "/notifications"].every((route) => shell.includes(`"${route}"`)), "Dashboard must retain links to core business screens.");

// 10B: Operational screen route coverage. Visual viewport verification remains a manual QA task.
const requiredPaths = [
  "app/dashboard/business/[id]/appointments/page.tsx",
  "app/dashboard/business/[id]/calendar/page.tsx",
  "app/dashboard/business/[id]/customers/page.tsx",
  "app/dashboard/business/[id]/settings/page.tsx",
  "app/dashboard/business/[id]/notifications/page.tsx",
  "app/dashboard/business/[id]/services/page.tsx",
  "app/dashboard/business/[id]/hours/page.tsx",
  "app/dashboard/business/[id]/whatsapp/page.tsx",
];
for (const path of requiredPaths) {
  check(`10B operational screen exists: ${path}`, await exists(path), "Required operational screen must remain present.");
}

// 10C: Keyboard and accessibility-oriented source safeguards.
check("10C dashboard uses semantic main landmark", /<main\b/.test(dashboard), "Dashboard must expose a main landmark.");
check("10C admin form controls have labels", /<label\b/.test(admin) && /<input\b/.test(admin) && /<select\b/.test(admin), "Form controls must remain associated with visible labels.");
check("10C dashboard actions use native controls", /<button\b/.test(shell) && /<Link\b/.test(shell), "Interactive actions must use keyboard-accessible native controls or links.");
check("10C async actions expose disabled state", /disabled=\{saving\}/.test(admin), "Submit action must expose a disabled state while saving.");
check("10C user-facing errors are rendered", /role=\{notice\.failed \? "alert"/.test(admin), "User-facing error messages must remain visible.");

// 10D: Route and file integrity checks for the mobile/accessibility review.
for (const path of ["app/dashboard/page.tsx", "app/dashboard/dashboard-client.tsx", ...requiredPaths]) {
  check(`10D required file exists: ${path}`, await exists(path), "Required dashboard file must remain present.");
}

const failures = checks.filter((item) => !item.condition);
for (const item of checks) {
  console.log(`${item.condition ? "PASS" : "FAIL"} ${item.name}`);
  if (!item.condition) console.log(`  ${item.details}`);
}
console.log(`\nPhase 10 accessibility/responsive checks: ${checks.length - failures.length}/${checks.length} passed`);
if (failures.length) process.exitCode = 1;
