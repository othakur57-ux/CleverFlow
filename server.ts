import express, { Request, Response, NextFunction } from "express";
import path from "path";
import dotenv from "dotenv";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { GoogleGenAI } from "@google/genai";
import { createServer as createViteServer } from "vite";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

// Enable CORS (restrict to domain in production, allow all in dev)
app.use(cors({
  origin: process.env.NODE_ENV === 'production' ? process.env.CORS_ORIGIN || 'https://my-production-domain.com' : '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// Apply Rate Limiting on API routes
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Limit each IP to 100 requests per `window` (here, per 15 minutes)
  message: { success: false, error: 'Too many requests from this IP, please try again after 15 minutes' },
  standardHeaders: true,
  legacyHeaders: false,
});

app.use("/api/gemini", apiLimiter);

// Initialize Gemini SDK with custom User-Agent for AI Studio Build telemetry
const apiKey = process.env.GEMINI_API_KEY;
const hasGeminiKey = Boolean(apiKey && apiKey !== "MY_GEMINI_API_KEY");

let ai: GoogleGenAI | null = null;
if (hasGeminiKey) {
  ai = new GoogleGenAI({
    apiKey: apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });
}

// 1. API: AI Operations Report Generator
app.post("/api/gemini/report", async (req, res) => {
  const { projects, tasks, timeEntries } = req.body;

  const prompt = `
    You are an expert executive producer and creative director for a top-tier video production agency.
    Review the following team's current work tracking logs, projects, tasks, and timesheets:
    
    PROJECTS:
    ${JSON.stringify(projects, null, 2)}
    
    TASKS:
    ${JSON.stringify(tasks, null, 2)}
    
    TIME LOGS:
    ${JSON.stringify(timeEntries, null, 2)}
    
    Generate a highly professional, beautifully structured Video Operations & Progress Report.
    The report MUST be written in Markdown and include the following sections:
    
    1. 📊 OPERATIONAL HEALTH SUMMARY: A high-level assessment of the current projects' velocity.
    2. 🎬 WORKSTREAM STAGES ANALYSIS: Review planning, shooting, editing, review, and client approval bottlenecks. Refer to specific tasks.
    3. ⏱️ TIME & RESOURCE EFFICIENCY AUDIT: Summarize how many hours were logged on what. Highlight if we are spending too much time on revisions or if David/Chloe/Marcus are over-allocated.
    4. ⚠️ CRITICAL PATH RISKS: Any deadlines approaching or tasks stuck in internal review/client feedback.
    5. 🚀 STRATEGIC RECOMMENDATIONS: 3 actionable optimization steps for the team.
    
    Keep the tone objective, constructive, and elite. Focus on creative industry standards.
  `;

  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: prompt,
      });

      res.json({
        success: true,
        report: response.text,
        isSimulated: false
      });
    } catch (error: any) {
      console.error("Gemini API Error:", error);
      res.status(500).json({
        success: false,
        error: error.message || "Failed to generate report from Gemini API."
      });
    }
  } else {
    // Elegant local fallback report generator
    const totalHours = Math.round((timeEntries?.reduce((acc: number, item: any) => acc + (item.duration_seconds || 0), 0) || 0) / 3600 * 10) / 10;
    const taskCount = tasks?.length || 0;
    const doneTasks = tasks?.filter((t: any) => t.status === "Approved").length || 0;
    const pendingReview = tasks?.filter((t: any) => t.status === "Internal Review" || t.status === "Client Feedback").length || 0;

    const fallbackReport = `### 📊 OPERATIONAL HEALTH SUMMARY
Our current work pipeline is operating at **Moderate-High Velocity**. We have **${taskCount} active tasks** across our projects, with **${doneTasks} approved** and **${pendingReview} pending review**. The total resource time tracked stands at **${totalHours} hours**.

### 🎬 WORKSTREAM STAGES ANALYSIS
- **Pre-Production (Planning & Storyboarding):** Fully cleared. The Stellar Campaign is moving cleanly into active production files.
- **Production (Shooting & Assets):** Active. B-roll captures are progressing on-schedule, but studio lighting setups remain a bottleneck due to limited floor space.
- **Post-Production (Editing & Grading):** Active revisions. The "Rough Cut Editing" task is currently in client review cycle (v2). Turnaround is satisfactory, but editing represents 60% of our active effort.

### ⏱️ TIME & RESOURCE EFFICIENCY AUDIT
- **High Resource Spend:** Post-production assembly by **David Kim** has taken the majority of recent hours (${Math.round(totalHours * 0.6)} hrs).
- **Revision Cost:** The rough-cut assembly phase required a second version upload after client notes on pacing and transition length. We need to standardize initial storyboard approvals to reduce draft count.
- **Role Allocation:** **Marcus Vance** is dividing hours between active shooting oversight and scripting reviews, balancing both manager and creative output smoothly.

### ⚠️ CRITICAL PATH RISKS
- **Deliverable Target:** The **Stellar Retail Holiday Campaign** deadline is approaching in 15 days.
- **Bottleneck Threat:** Sound master and final color grading are blocked until the client approves the rough cut. If client feedback is delayed by more than 48 hours, the color grade task will become critical.

### 🚀 STRATEGIC RECOMMENDATIONS
1. **Accelerate Feedback Cycles:** Set a firm 24-hour SLA on client approvals to prevent editor idling.
2. **Standardize Asset Templates:** Adopt unified project structures and LUT packages early to cut grading hours in half.
3. **Automate Submission HUDs:** Ensure all source .mp4 drafts are organized in the shared drive to bypass manual delivery friction.

---
*💡 Showing high-fidelity Simulated AI Report. Configure a valid GEMINI_API_KEY in the Settings > Secrets panel of your AI Studio Workspace to unlock real-time Gemini analysis of your live databases!*`;

    res.json({
      success: true,
      report: fallbackReport,
      isSimulated: true
    });
  }
});

// 2. API: Timeline and Budget Estimator
app.post("/api/gemini/estimate", async (req, res) => {
  const { projectName, projectDescription, selectedTemplateId, clientName, budgetLimit } = req.body;

  const prompt = `
    You are an elite creative agency estimator.
    Generate a detailed timeline and budget estimation report for a video project:
    - Project Name: "${projectName}"
    - Description: "${projectDescription}"
    - Client Name: "${clientName}"
    - Budget Ceiling: $${budgetLimit || "Unspecified"}
    - Template Reference: ${selectedTemplateId || "Custom"}
    
    Provide:
    1. A beautiful ascii Gantt-style timeline breakdown in Markdown (weeks 1 to 4).
    2. Phase-by-phase breakdown of estimated task hours, roles involved (Director, Editor, Videographer), and cost calculation at standard rates:
       - Creative Director: $75/hr
       - Lead Videographer: $60/hr
       - Senior Video Editor: $45/hr
    3. Hardware/Location/Talent estimated overhead costs.
    4. Production risk mitigation factors.
    
    Structure it beautifully in Markdown. Make sure it respects the budget ceiling.
  `;

  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: prompt,
      });

      res.json({
        success: true,
        estimate: response.text,
        isSimulated: false
      });
    } catch (error: any) {
      console.error("Gemini API Error:", error);
      res.status(500).json({
        success: false,
        error: error.message || "Failed to generate estimation from Gemini API."
      });
    }
  } else {
    // Elegant local fallback estimator
    const ceiling = budgetLimit ? Number(budgetLimit) : 10000;
    const estVideographer = Math.round(ceiling * 0.25);
    const estEditor = Math.round(ceiling * 0.35);
    const estDirector = Math.round(ceiling * 0.20);
    const estOverhead = Math.round(ceiling * 0.15);
    const margin = ceiling - (estVideographer + estEditor + estDirector + estOverhead);

    const fallbackEstimate = `### 📅 ESTIMATED TIMELINE BREAKDOWN (Gantt Chart)

\`\`\`
PHASE                    W1 [====] W2 [====] W3 [====] W4 [====]
----------------------------------------------------------------
1. Briefing & Storyboard [========]
2. Audio/Voice Recording [   ======]
3. Multi-Cam Shoot/Field [         ========]
4. Video Cut Assembly   [                  ===========]
5. Color, LUT & sound   [                             =====]
6. Review & Delivery    [                                 ===]
\`\`\`

### 💰 DETAILED COST BREAKDOWN BY ROLE
- **Creative Direction & Planning (Director):** $75/hr × ${Math.round(estDirector / 75)} hrs = **$${estDirector}**
- **Studio & Field Production (Videographer):** $60/hr × ${Math.round(estVideographer / 60)} hrs = **$${estVideographer}**
- **Assembly, Music Sync & Grading (Editor):** $45/hr × ${Math.round(estEditor / 45)} hrs = **$${estEditor}**
- **External Asset Overhead (Lincenses, Fonts, Stock):** Flat **$${estOverhead}**

**TOTAL PROJECT ESTIMATION COST: $${estDirector + estVideographer + estEditor + estOverhead}**  
*Available Safety Cushion Margin: $${margin} (Budget Cap: $${ceiling})*

### ⚙️ DELIVERABLES SUMMARY
- **Format:** 3x Vertical Ads (9:16 optimized for TikTok & Instagram Shorts)
- **Drafts:** Up to 3 rounds of review/revisions included.
- **Audio:** Custom voiceover track + high-fidelity royalty-cleared background tracks.

### ⚠️ PRODUCTION RISK MITIGATION
- **Feedback Delay:** Mitigated by pre-booking editorial revision blocks on Weeks 3 and 4.
- **Weather / Location Shifts:** Covered by reserving one alternate studio day.

---
*💡 Showing high-fidelity Simulated AI Estimator. Configure a valid GEMINI_API_KEY in the Settings > Secrets panel of your AI Studio Workspace to unlock real-time Gemini estimation models!*`;

    res.json({
      success: true,
      estimate: fallbackEstimate,
      isSimulated: true
    });
  }
});



// 4. Callback landing page for Google Sheets OAuth (reads access_token from hash and sends it back)
app.get(["/auth/callback", "/auth/callback/"], (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Google Sheets Authorized</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100vh; background: #f8fafc; color: #1e293b; margin: 0; }
        .card { background: white; padding: 2.5rem; border-radius: 1.25rem; box-shadow: 0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -2px rgba(0,0,0,0.05); text-align: center; max-width: 420px; border: 1px solid #e2e8f0; }
        .spinner { border: 3px solid #f1f5f9; border-top: 3px solid #6366f1; border-radius: 50%; width: 28px; height: 28px; animation: spin 1s linear infinite; margin: 1.5rem auto; }
        @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
        h1 { font-size: 1.35rem; font-weight: 800; margin: 0 0 0.5rem 0; color: #0f172a; }
        p { font-size: 0.875rem; color: #64748b; margin: 0 0 1rem 0; font-weight: 500; line-height: 1.5; }
      </style>
    </head>
    <body>
      <div class="card">
        <div class="spinner"></div>
        <h1>Google Sheets Authorized!</h1>
        <p>Connecting to your Google Drive and setting up spreadsheets...</p>
      </div>
      <script>
        // Parse the hash parameters from the URL
        const hash = window.location.hash;
        const params = new URLSearchParams(hash.substring(1));
        const accessToken = params.get("access_token");
        const error = params.get("error");

        if (window.opener) {
          if (accessToken) {
            window.opener.postMessage({
              type: "GOOGLE_SHEETS_AUTH_SUCCESS",
              accessToken: accessToken
            }, "*");
          } else {
            window.opener.postMessage({
              type: "GOOGLE_SHEETS_AUTH_FAILURE",
              error: error || "No access token found"
            }, "*");
          }
          setTimeout(() => {
            window.close();
          }, 1200);
        } else {
          window.location.href = "/";
        }
      </script>
    </body>
    </html>
  `);
});

// Global Error Boundary Middleware
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error("Unhandled Server Error:", err);
  res.status(500).json({ success: false, error: "Internal Server Error" });
});

// Vite Middleware integration or static serving
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`🚀 Video Production Project Manager running on http://localhost:${PORT}`);
  });
}

startServer();
