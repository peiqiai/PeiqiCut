import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { CAPTION_FONT_OPTIONS, getCaptionFontId } from "./captionFonts";
import {
	getImportedFontId,
	importImportedCaptionFont,
	removeImportedCaptionFont,
	useImportedCaptionFonts,
} from "./importedCaptionFonts";

const IMPORT_PREFIX = "custom:";

/**
 * Font picker for captions: the bundled faces plus anything the user imported.
 * Kept as its own component so the imported-font subscription lives next to the
 * UI that renders it instead of adding hook ordering constraints to SettingsPanel.
 */
export function CaptionFontPicker({
	value,
	onChange,
	label,
}: {
	value: string;
	onChange: (fontFamily: string) => void;
	label: string;
}) {
	const importedFonts = useImportedCaptionFonts();

	const options = [
		...CAPTION_FONT_OPTIONS,
		...importedFonts.map((font) => ({
			id: `${IMPORT_PREFIX}${font.id}`,
			label: font.name,
			family: font.family,
		})),
	];

	const selectedId = options.find((option) => option.family === value)?.id ?? getCaptionFontId(value);
	const selectedImportedId = getImportedFontId(value);

	return (
		<div className="flex flex-col gap-1.5">
			<div className="flex items-center justify-between gap-3 rounded-lg bg-foreground/[0.03] px-2.5 py-2">
				<div className="text-[10px] text-muted-foreground">{label}</div>
				<Select
					value={selectedId}
					onValueChange={(id) => {
						const option = options.find((entry) => entry.id === id);
						if (option) {
							onChange(option.family);
						}
					}}
				>
					<SelectTrigger className="h-9 w-[160px] rounded-xl border-foreground/10 bg-foreground/5 text-sm text-foreground hover:bg-foreground/10">
						<SelectValue />
					</SelectTrigger>
					<SelectContent className="border-foreground/10 bg-editor-surface-alt text-foreground">
						{CAPTION_FONT_OPTIONS.map((option) => (
							<SelectItem key={option.id} value={option.id}>
								{option.label}
							</SelectItem>
						))}
						{importedFonts.map((font) => (
							<SelectItem key={`${IMPORT_PREFIX}${font.id}`} value={`${IMPORT_PREFIX}${font.id}`}>
								{font.name}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>
			<div className="flex gap-1.5">
				<button
					type="button"
					onClick={() => void importImportedCaptionFont()}
					className="rounded-lg border border-foreground/10 bg-foreground/[0.04] px-2.5 py-1 text-[11px] text-foreground transition-colors hover:bg-foreground/10"
				>
					导入字体…
				</button>
				{selectedImportedId ? (
					<button
						type="button"
						onClick={() => void removeImportedCaptionFont(selectedImportedId)}
						className="rounded-lg border border-foreground/10 bg-foreground/[0.04] px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-foreground/10"
					>
						移除
					</button>
				) : null}
			</div>
		</div>
	);
}
