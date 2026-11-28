function normalizeLocalPath(value: string): string {
	const normalized = value.replace(/\\/g, "/").replace(/\/+$/u, "");
	return /^[a-z]:/i.test(normalized) ? normalized.toLowerCase() : normalized;
}

/** Compare recording paths across file:// vs native separators. */
export function pathsMatchForSession(
	left: string | null | undefined,
	right: string | null | undefined,
): boolean {
	if (!left || !right) {
		return false;
	}
	return normalizeLocalPath(left) === normalizeLocalPath(right);
}