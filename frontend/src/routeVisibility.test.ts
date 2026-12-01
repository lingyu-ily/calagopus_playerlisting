import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
	captureServerAvailability,
	clearServerAvailabilityForTests,
	readServerAvailability,
	setServerAvailability,
	showForServerPath,
	shouldQueryPlayerCount,
	shouldShowPlayerCount,
} from "./routeVisibility.ts";

describe("Player Listing route visibility", () => {
	afterEach(clearServerAvailabilityForTests);
	it("shows only explicitly enabled servers", () => {
		setServerAvailability("yes", true);
		setServerAvailability("no", false);
		assert.equal(showForServerPath("/server/yes/players"), true);
		assert.equal(showForServerPath("/server/no/players"), false);
		assert.equal(showForServerPath("/server/unknown/players"), false);
	});

	it("captures only the server detail response", () => {
		captureServerAvailability("/api/client/servers/demo", { server: { playerlisting_enabled: true } });
		captureServerAvailability("/api/client/servers/other/extensions/x", { server: { playerlisting_enabled: true } });
		assert.equal(showForServerPath("/server/demo"), true);
		assert.equal(showForServerPath("/server/other"), false);
	});

	it("normalizes camelCase and snake_case availability fields", () => {
		assert.equal(readServerAvailability({ playerlistingEnabled: true }), true);
		assert.equal(readServerAvailability({ playerlistingEnabled: false }), false);
		assert.equal(readServerAvailability({ playerlisting_enabled: true }), true);
		assert.equal(readServerAvailability({ playerlisting_enabled: false }), false);
		assert.equal(readServerAvailability({}), undefined);
		assert.equal(readServerAvailability({ playerlistingEnabled: "true" }), undefined);
		assert.equal(readServerAvailability(null), undefined);
	});

	it("shows the card by permission but queries only mapped servers", () => {
		assert.equal(shouldShowPlayerCount(true), true);
		assert.equal(shouldShowPlayerCount(false), false);
		assert.equal(shouldQueryPlayerCount(true, { playerlistingEnabled: true }), true);
		assert.equal(shouldQueryPlayerCount(true, { playerlistingEnabled: false }), false);
		assert.equal(shouldQueryPlayerCount(false, { playerlistingEnabled: true }), false);
	});
});
