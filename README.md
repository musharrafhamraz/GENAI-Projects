# 🤖 Autonomous Coding Assistant — VS Code Extension

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![VS Code](https://img.shields.io/badge/VS_Code-007ACC?logo=visualstudiocode&logoColor=white)
![Groq](https://img.shields.io/badge/Groq-F55036?style=flat)

An **AI-powered coding assistant for VS Code, running on Groq models**. Review a file, refactor a selection, explain confusing code, or ask the AI anything — without leaving the editor. A sidebar chat view keeps the assistant one click away.

> Part of the GENAI-Projects collection. The extension's display name is **Autonomous Coding Assistant** (`autonomous-coding-assistant`, v0.0.1).

## ✨ Features

| Command | What it does |
|---|---|
| `Autonomous Assistant: Review this file` | Reviews the current file for bugs, smells and improvements |
| `Autonomous Assistant: Refactor this code` | Refactors the selected code |
| `Autonomous Assistant: Explain this code` | Explains the selected code in plain language |
| `Autonomous Assistant: Ask AI about this code` | Ask any question about your code |
| `Autonomous Assistant: Set API Key` | Stores your Groq API key |

- 💬 **Sidebar chat view** — `Autonomous Assistant` activity-bar panel with a chat webview
- ⚡ **Groq-powered** — fast inference, so reviews and explanations come back in seconds
- 🔑 **Your key, your control** — API key set from inside VS Code

## 🛠️ Tech stack (verified from `package.json`)

- **TypeScript** — extension source (`src/`, `tsconfig.json`)
- **VS Code Extension API** — `vscode ^1.85.0`, webview sidebar, activity-bar container
- **Groq** — LLM backend for review / refactor / explain / ask
- **Node.js** — build & packaging (`package-lock.json` committed)

## 🚀 How to run

```bash
git clone https://github.com/musharrafhamraz/GENAI-Projects.git
cd GENAI-Projects

npm install

# (VS Code: Run → Start Debugging, or press F5)
```

To install it for real use, package it with `vsce`:

```bash
npm install -g @vscode/vsce
vsce package
# then install the generated .vsix in VS Code
```

## 📁 Project structure (verified)

```
GENAI-Projects/
├── package.json          # Extension manifest (commands, views, activation)
├── package-lock.json
├── tsconfig.json
├── .env.example
├── src/                  # TypeScript extension source
├── media/                # Icons & webview assets
└── .vscode/              # Debug / launch config
```

## 🤝 Contributing

Issues and pull requests welcome. Useful next steps: a `CONTRIBUTING.md`, model selection in settings, and tests for the Groq client.
