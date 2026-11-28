import { useEffect, useState } from "react";

/**
 * User-imported caption fonts.
 *
 * Files live in `<userData>/caption-fonts` (see electron/ipc/captions/fonts.ts).
 * Each one is read back through IPC and registered with the CSS Font Loading API
 * under a stable `Recordly-<id>` family, so a saved project keeps pointing at a
 * resolvable family even after an app restart.
 */

export interface ImportedCaptionFont {
	id: string;
	name: string;
	family: string;
}

const registered = new Map<string, FontFace>();
const listeners = new Set<() => void>();

let importedFonts: ImportedCaptionFont[] = [];

function emit() {
	for (const listener of listeners) {
		listener();
	}
}

export function getImportedCaptionFonts() {
	return importedFonts;
}

export function getImportedFontFamily(id: string) {
	return `"Recordly-${id}", "Microsoft YaHei", sans-serif`;
}

/** Recover the import id from a stored `fontFamily` value, if it is one of ours. */
export function getImportedFontId(fontFamily: string | undefined) {
	const match = /"Recordly-([a-z0-9_-]+)"/.exec(fontFamily ?? "");
	return match?.[1] ?? null;
}

async function registerFont(font: ImportedCaptionFont) {
	if (registered.has(font.id)) {
		return;
	}

	const result = await window.electronAPI.readCaptionFont(font.id);
	if (!result?.success || !result.data) {
		return;
	}

	const bytes =
		result.data instanceof Uint8Array ? result.data : new Uint8Array(result.data as ArrayBuffer);
	// Copy into a standalone ArrayBuffer: the IPC payload may be a view with an offset.
	const buffer = bytes.slice().buffer;
	const face = new FontFace(`Recordly-${font.id}`, buffer);
	await face.load();
	document.fonts.add(face);
	registered.set(font.id, face);
}

export async function refreshImportedCaptionFonts() {
	try {
		const result = await window.electronAPI.listCaptionFonts();
		const fonts = (result?.fonts ?? []).map((font) => ({
			id: font.id,
			name: font.name,
			family: getImportedFontFamily(font.id),
		}));
		importedFonts = fonts;
		emit();
		await Promise.all(fonts.map((font) => registerFont(font).catch(() => undefined)));
		emit();
	} catch {
		importedFonts = [];
		emit();
	}
}

export async function importImportedCaptionFont() {
	const result = await window.electronAPI.importCaptionFont();
	if (result?.success) {
		await refreshImportedCaptionFonts();
	}
	return result;
}

export async function removeImportedCaptionFont(id: string) {
	const result = await window.electronAPI.deleteCaptionFont(id);
	const face = registered.get(id);
	if (face) {
		document.fonts.delete(face);
		registered.delete(id);
	}
	await refreshImportedCaptionFonts();
	return result;
}

/** Subscribes the component to the imported font list and refreshes it once. */
export function useImportedCaptionFonts() {
	const [fonts, setFonts] = useState<ImportedCaptionFont[]>(importedFonts);

	useEffect(() => {
		const listener = () => setFonts([...importedFonts]);
		listeners.add(listener);
		void refreshImportedCaptionFonts();
		return () => {
			listeners.delete(listener);
		};
	}, []);

	return fonts;
}
