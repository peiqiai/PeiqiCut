import { lazy, type ReactElement, Suspense } from "react";
import type { ProjectDraftEntry, ProjectLibraryEntry } from "../../video-editor/ProjectBrowserDialog";
import { useLaunchPopoverCoordinator } from "./LaunchPopoverCoordinator";
import { HudPopover } from "./PopoverScaffold";

const ProjectBrowserDialog = lazy(() => import("../../video-editor/ProjectBrowserDialog"));

const POPOVER_ID = "projects";

export function ProjectPopover({
	trigger,
	entries,
	draftEntries,
	onOpenProject,
	onOpenDraft,
	onDiscardDraft,
}: {
	trigger: ReactElement;
	entries: ProjectLibraryEntry[];
	draftEntries?: ProjectDraftEntry[];
	onOpenProject: (projectPath: string) => void;
	onOpenDraft?: (videoPath: string) => void;
	onDiscardDraft?: (videoPath: string) => void;
}) {
	const { isOpen, requestOpen, requestClose } = useLaunchPopoverCoordinator();
	const open = isOpen(POPOVER_ID);

	return (
		<HudPopover
			open={open}
			onOpenChange={(nextOpen) => {
				if (!nextOpen) {
					requestClose(POPOVER_ID);
					return;
				}
				requestOpen(POPOVER_ID);
			}}
			trigger={trigger}
			align="center"
		>
			<Suspense fallback={null}>
				<ProjectBrowserDialog
					open={open}
					onOpenChange={(nextOpen) => {
						if (!nextOpen) requestClose(POPOVER_ID);
					}}
					entries={entries}
					draftEntries={draftEntries}
					renderMode="inline"
					onOpenDraft={(videoPath) => {
						onOpenDraft?.(videoPath);
						requestClose(POPOVER_ID);
					}}
					onDiscardDraft={(videoPath) => {
						void onDiscardDraft?.(videoPath);
					}}
					onOpenProject={(path) => {
						onOpenProject(path);
						requestClose(POPOVER_ID);
					}}
				/>
			</Suspense>
		</HudPopover>
	);
}
