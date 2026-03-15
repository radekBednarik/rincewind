import type { CliRenderer } from "@opentui/core";
import {
	BoxRenderable,
	ScrollBoxRenderable,
	TextRenderable,
} from "@opentui/core";
import type { SyncError } from "../../application/collector.ts";

const COLORS = {
	overlayBg: "#0d1117",
	border: "#f7768e",
	title: "#f7768e",
	timestamp: "#6b7399",
	country: "#e0af68",
	message: "#c0c8e8",
	empty: "#6b7399",
	hint: "#3a4070",
};

const formatTime = (ts: number): string =>
	new Date(ts).toLocaleTimeString(undefined, {
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hour12: false,
	});

export const createErrorLog = (renderer: CliRenderer) => {
	// Outer box — the overlay frame
	const overlay = new BoxRenderable(renderer, {
		id: "error-log-overlay",
		position: "absolute",
		width: "80%",
		height: "70%",
		top: "15%",
		left: "10%",
		zIndex: 100,
		flexDirection: "column",
		border: true,
		borderStyle: "rounded",
		borderColor: COLORS.border,
		backgroundColor: COLORS.overlayBg,
		title: " Sync Errors ",
		titleAlignment: "center",
		visible: false,
	});

	const hint = new TextRenderable(renderer, {
		id: "error-log-hint",
		content: "  Press Ctrl+E to close",
		fg: COLORS.hint,
		height: 1,
		marginBottom: 1,
	});

	const emptyNotice = new TextRenderable(renderer, {
		id: "error-log-empty",
		content: "  No errors this session.",
		fg: COLORS.empty,
		flexGrow: 1,
	});

	const scrollBox = new ScrollBoxRenderable(renderer, {
		id: "error-log-scroll",
		flexGrow: 1,
		scrollY: true,
		viewportCulling: true,
		stickyScroll: true,
		stickyStart: "bottom",
		visible: false,
	});

	overlay.add(hint);
	overlay.add(emptyNotice);
	overlay.add(scrollBox);

	// Track rendered rows so we only append new ones
	let renderedCount = 0;

	const update = (errors: SyncError[]): void => {
		if (errors.length === 0) {
			emptyNotice.visible = true;
			scrollBox.visible = false;
			renderedCount = 0;
			return;
		}

		emptyNotice.visible = false;
		scrollBox.visible = true;

		// Append only the rows we haven't rendered yet
		for (let i = renderedCount; i < errors.length; i++) {
			const e = errors[i];
			const row = new TextRenderable(renderer, {
				id: `err-row-${i}`,
				content: `[${formatTime(e.timestamp)}] ${e.countryName} (${e.countryCode}) — ${e.message}`,
				fg: COLORS.message,
				paddingX: 1,
			});
			scrollBox.add(row);
		}
		renderedCount = errors.length;
	};

	const toggle = (): void => {
		overlay.visible = !overlay.visible;
	};

	const isVisible = (): boolean => overlay.visible;

	return { overlay, update, toggle, isVisible };
};

export type ErrorLog = ReturnType<typeof createErrorLog>;
