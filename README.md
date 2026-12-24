# 🚀 LeadFlow AI
**The AI-Native CRM & Campaign Orchestration Platform**

LeadFlow is a state-of-the-art SaaS platform built for modern marketing teams. It combines robust lead management, multi-channel campaign deployment, and an intelligent workflow engine—all powered by Google Gemini 3.5 Flash.

## ✨ Features
- **Intelligent Lead Management**: Kanban and Table views with AI-driven Predictive Lead Scoring and Next-Best-Action (NBA) generation.
- **Campaign Wizard**: A 4-step wizard for crafting campaigns, featuring a built-in AI message generator that creates optimized, channel-specific variants.
- **Visual Workflow Automation**: A powerful drag-and-drop workflow builder to automate tasks, assign leads, and trigger API webhooks.
- **Premium Glassmorphic UI**: A dark-mode first, unified Zinc/Purple aesthetic built with raw CSS, ensuring top-tier performance and a stunning user experience.
- **Analytics Dashboard**: Real-time charts with smooth spline curves and gradient fills tracking funnel conversion and team performance.

## 🏗️ Architecture Stack
- **Frontend**: React 19, Vite, Lucide-React, Recharts.
- **Backend**: Node.js, Express.js.
- **Database / Auth**: Supabase (PostgreSQL).
- **AI Engine**: `@google/generative-ai` (Gemini 3.5 Flash).

## Deployment

See [release checks](RELEASE.md) for configuration, the campaign migration, staging and rollback.

## 🚀 Quick Start (Local Development)

### 1. Backend Setup
1. Navigate to the backend directory:
   ```bash
   cd backend
   ```
2. Install dependencies:
   ```bash
   npm ci
   ```
3. Copy the environment template and fill in your keys:
   ```bash
   cp .env.example .env
   ```
   *(Ensure you provide your `GEMINI_API_KEY` and `SUPABASE_URL`)*
4. Start the development server:
   ```bash
   npm run dev
   ```

### 2. Frontend Setup
1. Navigate to the frontend directory:
   ```bash
   cd frontend
   ```
2. Install dependencies:
   ```bash
   npm ci
   ```
3. Start the Vite dev server:
   ```bash
   npm run dev
   ```

## 🧪 Testing & CI/CD
This project uses **Jest + Supertest** for the backend API testing and **Vitest + React Testing Library** for the frontend component testing.
GitHub Actions runs tests. Vercel and Render deploy through their own Git integrations.

To run tests locally:
```bash
# Backend
cd backend && npm test

# Frontend
cd frontend && npm test
```

## 📜 License
Proprietary - LeadFlow.
