import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.tsx";
import { preloadCaptionFonts } from "./components/video-editor/captionFonts.ts";
import { refreshImportedCaptionFonts } from "./components/video-editor/importedCaptionFonts.ts";
import { I18nProvider } from "./contexts/I18nContext.tsx";
import { ThemeProvider } from "./contexts/ThemeContext.tsx";
import "./index.css";
import "./fonts/captionFonts.css";

document.documentElement.dataset.platform = /mac/i.test(navigator.platform) ? "macos" : "other";

// Canvas rendering falls back silently until the bundled faces are ready, so warm
// them up before the first frame can be drawn.
void preloadCaptionFonts();
// User-imported fonts must also be registered before any canvas draws captions.
void refreshImportedCaptionFonts();

ReactDOM.createRoot(document.getElementById("root")!).render(
	<React.StrictMode>
		<ThemeProvider>
			<I18nProvider>
				<App />
			</I18nProvider>
		</ThemeProvider>
	</React.StrictMode>,
);
