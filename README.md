<p align="center">
  <img src="brand/white-rabbit-symbol.png" alt="White Rabbit symbol" width="220">
</p>
<p align="center">
  <img src="brand/white-rabbit-text-logo.png" alt="WHITE RABBIT" width="560">
</p>

# WHITE RABBIT MINI

A fast, privacy-focused AI agent extension for Chrome/Brave that works directly in your browser. Built on the DevTools Protocol for reliable page control, with a minimalist interface and full transparency.

<div align="center">

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE.txt)
[![Release](https://img.shields.io/github/v/release/Rafse7en/white-rabbit-mini)](https://github.com/Rafse7en/white-rabbit-mini/releases)
[![validate](https://github.com/Rafse7en/white-rabbit-mini/actions/workflows/validate.yml/badge.svg)](https://github.com/Rafse7en/white-rabbit-mini/actions/workflows/validate.yml)

**[Install v1.9.0 from the Chrome Web Store](https://chromewebstore.google.com/detail/dneiibdjbjlmbocfddafadlkpbaidlnk)** · [Download v1.9.0](https://github.com/Rafse7en/white-rabbit-mini/releases/tag/v1.9.0) · [cybersalazar.com](https://cybersalazar.com)

Built by CyberSage Technologies.

</div>

## 🚀 Quick Start

1. **Install**: [White Rabbit Mini v1.9.0 on the Chrome Web Store](https://chromewebstore.google.com/detail/dneiibdjbjlmbocfddafadlkpbaidlnk). Manual alternative: download this repo, open `brave://extensions` (or `chrome://extensions`), enable **Developer mode**, choose **Load unpacked**, and select the folder. Keep the folder in place while using the extension.

2. **Refresh**: Refresh any webpages that were already open during installation.

3. **Connect**: Open **Settings → Providers** to connect your AI model provider (OpenAI, Anthropic, Ollama, LM Studio, etc.).

4. **Use**: Click the rabbit icon on any webpage to open the inline composer. Press Enter to send, Shift+Enter for a new line.

## ✨ Features

White Rabbit Mini is minimal by design: an extension, a composer, a rabbit. The engineering sits underneath, in the machinery that keeps the agent running when providers throttle, contexts overflow, and connections drop.

- **Rate Governor**: Learns each provider's real limits as it works, paces requests to stay under them, and explains its waits in plain language instead of dying on a 429
- **Circuit Breaker**: When a provider goes down, the breaker opens, requests pause with a clear "paused" refusal, and a trial call probes for recovery instead of hammering a dead endpoint
- **Context Budgeting**: Tracks the model's context window, prunes old tool output first, and keeps long sessions inside the limit instead of truncating blindly
- **Offline Queue**: Tasks queued with no connection drain in order when connectivity returns, each with its own timeout and error path
- **Local or Cloud, Your Call**: OpenAI, Anthropic, Google, OpenRouter, DeepSeek, xAI, plus fully local models through Ollama and LM Studio, switchable per task
- **No Telemetry**: No analytics, no phone-home; the analytics pipeline is disabled in the build itself, not just in settings. Keys and conversations stay in local storage on your machine
- **Browser Control**: Uses Chrome's DevTools Protocol for fast, reliable page interaction
- **Full Transparency**: See every action, every step, every API call
- **Inline Composer**: A floating rabbit icon that stays with you across pages
- **Optional Companion**: The rabbit is an extra, not a requirement: it can be turned off entirely in settings
- **Smart Handover**: Payments, passwords, and sensitive actions always require your approval
- **Auto Mode**: Let the agent submit, send, and upload without asking (safely)
- **Voice Input**: Talk instead of type using OpenAI or Gemini voice models
- **Muse Integration**: Open Meta's Muse agent in a small window (no API key needed)
- **Shortcuts**: Type `/` to run saved prompts
- **Themes**: Light, dark, or Matrix-inspired color schemes

## 📸 Screenshots

<p align="center">
  <img src="screenshots/mini-panel-home.png" alt="White Rabbit Mini panel" width="320">
  <img src="screenshots/mini-settings.png" alt="White Rabbit Mini settings" width="560">
</p>

## 📖 How It Works

WHITE RABBIT MINI is an AI agent that:
1. Reads the current webpage's content and structure
2. Plans actions based on your request
3. Executes them via the DevTools Protocol (clicks, typing, navigation, screenshots)
4. Shows you every step in real-time
5. Asks for approval when needed (payments, passwords, sensitive actions)

### The Rabbit Interface
- **Click the rabbit** to open the composer
- **Enter your request**: "Summarize this article", "Book a flight to Tokyo", etc.
- **Watch it work**: The agent reads, clicks, types, and navigates while you observe
- **Stop/Continue**: Pause and resume tasks that hit step limits
- **Copy/Recall**: Copy replies or recall earlier messages
- **Compact**: The percentage shows how full the model's context is; click it to summarise older steps
- **Drag to move**: Reposition the rabbit anywhere on the page

## 🎯 Use Cases

- **Research**: Search multiple sites and compile results into a table
- **Forms**: Fill in complex forms with exact details you provide
- **Summaries**: Get bullet-point summaries of long articles or reports
- **Navigation**: Browse unfamiliar sites with guided assistance
- **Data Extraction**: Pull specific information from websites
- **Shopping**: Compare prices and read reviews (with your approval)

## 🔧 Settings & Customization

### General
- **Agent Mode**: Ask before changes / Auto mode
- **Default Model**: Choose which model starts new conversations
- **Reasoning Effort**: Low, Medium, or High
- **Page Border**: Glowing border shows when the agent is working
- **Keyboard Shortcut**: Customize how to open the side panel

### Providers
- **Local**: Ollama, LM Studio (nothing leaves your machine)
- **Cloud**: OpenAI, Anthropic, Google Gemini, OpenRouter, Groq (also xAI Grok, DeepSeek and Mistral presets)
- **Server**: Self-hosted or custom endpoints
- **Voice Models**: OpenAI or Gemini voice models for hands-free use

### Permissions
- **Tab Groups**: Name tab groups after tasks
- **Notifications**: Get alerts when tasks complete or need you
- **Save Files**: Download generated reports, tables, and documents

## 🛡️ Safety & Privacy

- **Never shares** your conversations, API keys, or browsing history
- **Always asks** before payments, passwords, or sensitive actions
- **Transparent logging**: See every action in the conversation transcript
- **No telemetry**: no usage statistics, pings or analytics of any kind; the extension contacts only the model providers you set up
- **Local storage**: All settings and data stored in your browser
- **One disclosed exception**: to display muse.ai inside the extension's own panel, the extension removes muse.ai's framing protections (X-Frame-Options and Content-Security-Policy) for that framed view only, scoped to muse.ai and to frames the extension itself creates. Ordinary websites cannot use this, and no other site's headers are touched.

## 📦 Technical Details

### Architecture
- **Background Service**: `mini-worker.js` loads the browser control engine
- **Content Script**: `mini/companion.js` injects the rabbit UI
- **IndexedDB**: Conversation history and settings stored locally
- **DevTools Protocol**: Direct browser control via Chrome's protocol

### Browser Requirements
- Chrome 125+ or Brave with Manifest V3 support
- SidePanel API support (built-in since Chrome 125)

### Storage
- Conversations, entries, runs, and blobs stored in IndexedDB
- API keys and provider settings in `chrome.storage.local`
- Session data in `chrome.storage.session`

## 🌐 Muse (muse.ai) Integration

Click **Muse** in the rabbit's composer or press **Alt+Shift+M** to open Meta's Muse agent in a small window. Muse uses your muse.ai login (no API key needed) and carries out browser actions through its own Muse extension.

### How Muse Works
- Adds a browser rule to remove muse.ai's anti-framing headers only for this extension's pages
- Inside the Muse window, muse.ai runs without its Content-Security-Policy and X-Frame-Options headers; normal muse.ai tabs are unaffected
- Other websites cannot frame muse.ai
- Keep the Muse extension installed for full functionality

## 🌍 i18n Support

WHITE RABBIT MINI supports multiple languages:
- English (default)
- Simplified Chinese (zh_CN)
- Traditional Chinese (zh_TW)

Translation strings are loaded from the bundled localization files.

## 📜 License

WHITE RABBIT MINI is open source under the Apache License 2.0.

### Credits
Built on the foundation of the Nanobrowser project. This independent customization uses the packaged browser agent and settings interface. Upstream project and dependency credits are available in **About → Licences**.

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## 📞 Support & Community

- **GitHub Issues**: Report bugs and request features
- **GitHub Stars**: Support the project by starring the repository
- **Feedback**: Your input helps make WHITE RABBIT MINI better for everyone
- **Email**: Limited support is available at [contact@cybersalazar.com](mailto:contact@cybersalazar.com). White Rabbit Mini is a small-team product, so replies may take a few days; GitHub Issues is the faster route for bugs.

## 📄 Changelog

### Version 1.9.0
- **No telemetry.** The build sent an "anonymous daily count" and usage statistics to PostHog (`us.i.posthog.com`, with a project key carried over from the upstream build), both switched on by default. The endpoint, the key and the start-up step are removed, both switches are forced off, the two toggles are gone from Settings → Data and the welcome tips, and analytics data an older version stored is deleted on start-up. The test panel's analytics self-test is removed with it
- **Much lighter full chat.** The background rain repainted the whole panel, text included, every frame (about 40% of a core with nothing happening); it now slides on its own layers at 15 frames a second and looks the same. Every streamed word also re-parsed the Markdown of every earlier reply, so the cost grew with each reply (5th reply: about half a core); finished replies are no longer parsed again and date formatters are reused. Measured in headless Brave: idle 401 → 45 ms of CPU a second for the whole browser; the full chat's cost while streaming stays flat at about 100–125 ms a second instead of climbing
- Each reply shows the model that wrote it: next to the timestamp in the full chat, and as "via <model>" under the reply in the rabbit's composer
- Rate limits: the wait message names the real reason (this extension's own pacing, or the quota the provider named) instead of always quoting a token limit learned earlier
- Rate limits: requests-per-minute limits are learned from Gemini, OpenAI, Groq and Anthropic refusals and paced, so a request-limited model stops cycling through refusals
- Rate limits: a known token-per-minute limit no longer compacts the conversation to about 25k tokens; history may now use up to half a minute's token budget (a 250k limit allows about 125k)
- Tests: `tests/perf-brave.mjs` measures CPU per part of the extension and fails if the full chat's cost grows with conversation length; the end-to-end test now fails if the worker contacts any host but the model server

### Version 1.8.0
- Merged the Desktop and Documents copies into one (this folder)
- Fixed: the background service worker could not start (a module with a syntax error and DOM code was loaded into it)
- Circuit breaker rebuilt: after 4 provider outages in a row (network errors, timeouts, 5xx) calls pause for 30 s, then one test call; it guards every model call
- Offline: messages to cloud models wait for the connection while the page stays open; local models are never held back
- Tab watcher rebuilt on tab events (no polling, nothing left running)
- Rabbit composer: Save (conversation as Markdown) and ⓘ Diagnostics
- Tests: `node --test tests/unit.test.mjs tests/worker-load.test.mjs` and `node tests/e2e-brave.mjs`
- Modules that were never loaded at runtime (error-handling, error-ui, model loader, toast, debug overlay and similar) moved to `unwired/`

### Version 1.7.0
- Groq preset in Settings → Providers → Add a provider (key from console.groq.com/keys)
- Groq model lists show chat models only; each model's context and output limits come from Groq
- Retries Groq's malformed tool calls (`tool_use_failed`) and capacity errors (498)
- Learns Groq's tokens-per-minute limit from 429 and 413 replies; small limits get the short tool set and a smaller reply budget

### Version 1.6.0
- Compact button with a context meter in the side panel and the rabbit's composer (typing `/compact` still works)
- Local models: short tool definitions on windows up to 40,960 tokens, essential tools only up to 12,288
- Local models: uses the context length the server has really loaded (LM Studio, Ollama, llama.cpp, vLLM) and checks again after the first reply
- LM Studio conversations are trimmed before they overflow, instead of after an error
- For the best results load local models with a context length of 16,384 or more

### Version 1.5.0
- Rate limits: waits as long as the provider asks (including Gemini's `retryDelay`), then continues the run
- Learns a model's input-tokens-per-minute limit and paces all conversations that use it
- Drops stale page content from 80,000 tokens instead of about 400,000 on million-token models
- Daily-quota and billing refusals stop at once with a plain message
- Fixed reading the context size from llama.cpp-style errors

### Version 1.4.1
- Performance improvements to page reading
- Better handling of dynamic content
- Fixed issues with certain websites

### Version 1.4.0
- Enhanced voice input support
- Improved Muse integration
- New theme options

### Version 1.3.0
- Auto mode improvements
- Better file handling
- Shortcuts feature added

---

**Made with ❤️ by the WHITE RABBIT MINI team**

[Website](https://cybersalazar.com) | [Star us on GitHub](https://github.com/Rafse7en/white-rabbit-mini) | [Read the full documentation](https://github.com/Rafse7en/white-rabbit-mini/blob/main/README.md)
