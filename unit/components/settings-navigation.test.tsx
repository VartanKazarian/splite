import { afterEach, beforeEach, expect, test } from "bun:test";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { Route as SettingsRoute } from "../../src/routes/settings";
import { staffSession } from "../../src/lib/api";
import { I18nProvider } from "../../src/lib/i18n";
import { stubApi } from "./api-stub";

const originalFetch = globalThis.fetch;

beforeEach(() => {
  localStorage.clear();
  staffSession.set({
    accessToken: "test-owner-token",
    expiresIn: 3600,
    user: { id: "owner", email: "owner@example.test", role: "OWNER", restaurantId: "rest" },
  });
  stubApi({
    "GET /api/v1/auth/me": { status: 200, body: { user: staffSession.get()?.user } },
    "GET /api/v1/menu/settings": {
      status: 200,
      body: { menuCurrency: "VES", vatBps: 0, serviceChargeBps: 0 },
    },
    "GET /api/v1/account": { status: 200, body: { name: "Test Restaurant" } },
    "GET /api/v1/auth/mfa": { status: 200, body: { enabled: false, recoveryCodesRemaining: 0 } },
  });
});

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
  localStorage.clear();
});

async function openSettings(path = "/settings") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const root = createRootRoute({ component: Outlet });
  // `exactOptionalPropertyTypes`: the route's component is optional in its
  // type, so it is checked here rather than passed on as possibly undefined.
  const SettingsPage = SettingsRoute.options.component;
  if (!SettingsPage) throw new Error("the /settings route has no component");
  const settings = createRoute({
    getParentRoute: () => root,
    path: "/settings",
    component: SettingsPage,
  });
  const router = createRouter({
    routeTree: root.addChildren([settings]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  await router.load();
  render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <RouterProvider router={router} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return router;
}

test("the avatar account link opens account settings without remounting Settings", async () => {
  const user = userEvent.setup();
  const router = await openSettings();
  await screen.findByTestId("settings-tab-restaurante");
  await user.click(screen.getByRole("button", { name: "Cuenta" }));
  await user.click(await screen.findByRole("menuitem", { name: "Tu cuenta" }));
  await waitFor(() => expect(router.state.location.hash).toBe("cuenta"));
  await waitFor(() => expect(document.querySelector("#cuenta")).not.toBeNull());
  expect(document.querySelector("#restaurante")).toBeNull();
});

test("settings tabs, return link and subsequent account navigation share router state", async () => {
  const user = userEvent.setup();
  const router = await openSettings("/settings#cuenta");
  await waitFor(() => expect(document.querySelector("#cuenta")).not.toBeNull());
  await user.click(screen.getByRole("link", { name: /←/ }));
  await screen.findByTestId("settings-tab-cobros");
  await user.click(screen.getByTestId("settings-tab-cobros"));
  await waitFor(() => expect(router.state.location.hash).toBe("cobros"));
  expect(document.querySelector("#cobros")).not.toBeNull();
  await router.navigate({ to: "/settings", hash: "cuenta" });
  await waitFor(() => expect(document.querySelector("#cuenta")).not.toBeNull());
  expect(document.querySelector("#cobros")).toBeNull();
  await router.navigate({ to: "/settings", hash: "" });
  await waitFor(() => expect(document.querySelector("#restaurante")).not.toBeNull());
  expect(document.querySelector("#cuenta")).toBeNull();
});
