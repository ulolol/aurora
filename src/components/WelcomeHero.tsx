import React from 'react';
import {
  BarChart3,
  Code2,
  Compass,
  FileText,
  GitBranch,
  GraduationCap,
  Image as ImageIcon,
  Presentation,
  Sparkles,
} from 'lucide-react';
import { ChatMode } from '../types/aurora';
import { AuroraOrb } from './AuroraOrb';

interface WelcomeHeroProps {
  onSelectPreset: (opts: { mode: ChatMode; prompt: string; triggerAttach?: boolean }) => void;
}

export const WelcomeHero: React.FC<WelcomeHeroProps> = ({ onSelectPreset }) => {
  return (
    <section className="welcome-hero">
      <div className="welcome-title-wrap">
        <div className="welcome-kicker">
          <AuroraOrb size="xs" />
          <span>Powered by AuroraAI</span>
        </div>
        <h1 className="welcome-headline">
          Hello, Explorer
          <br />
          How can Aurora help you today?
        </h1>
        <p className="welcome-sub">
          Stream answers with live Google Search grounding, embed AI images, interactive charts,
          and Mermaid flowcharts inline, or launch Deep Research to compile slide decks, dashboards, and PDFs.
        </p>
      </div>

      <div className="bento-grid">
        <button
          type="button"
          className="bento-card"
          onClick={() =>
            onSelectPreset({
              mode: 'deep-research',
              prompt:
                'Conduct a comprehensive Deep Research analysis on the state of Solid-State Batteries in 2026: energy density benchmarks, key manufacturers, cost trajectories, and commercialization timeline.',
            })
          }
        >
          <span className="bento-card-icon warm">
            <Sparkles size={18} />
          </span>
          <div>
            <div className="bento-card-title">Deep Research</div>
            <div className="bento-card-desc">
              Multi-step web investigation compiled into interactive HTML slides, reports, or PDF.
            </div>
          </div>
        </button>

        <button
          type="button"
          className="bento-card"
          onClick={() =>
            onSelectPreset({
              mode: 'academic',
              prompt:
                'Summarize recent peer-reviewed advances on speculative decoding and KV-cache compression in large language models.',
            })
          }
        >
          <span className="bento-card-icon">
            <GraduationCap size={18} />
          </span>
          <div>
            <div className="bento-card-title">Academic Search</div>
            <div className="bento-card-desc">
              Query ArXiv, PubMed, IEEE, ACM, Nature, and 16+ scholarly repositories.
            </div>
          </div>
        </button>

        <button
          type="button"
          className="bento-card"
          onClick={() =>
            onSelectPreset({
              mode: 'chat',
              prompt:
                'Design a resilient TypeScript SSE stream parser with exponential backoff retry and clean AbortSignal cancellation.',
            })
          }
        >
          <span className="bento-card-icon">
            <Code2 size={18} />
          </span>
          <div>
            <div className="bento-card-title">Write &amp; Analyze Code</div>
            <div className="bento-card-desc">
              Step-by-step AuroraAI reasoning with adjustable thinking effort.
            </div>
          </div>
        </button>

        <button
          type="button"
          className="bento-card"
          onClick={() =>
            onSelectPreset({
              mode: 'chat',
              prompt: 'Analyze the attached file and extract the key findings and action items:',
              triggerAttach: true,
            })
          }
        >
          <span className="bento-card-icon">
            <FileText size={18} />
          </span>
          <div>
            <div className="bento-card-title">Summarize Files</div>
            <div className="bento-card-desc">
              Attach PDFs, images, code, or audio for native multimodal analysis.
            </div>
          </div>
        </button>
      </div>

      <div className="welcome-visual-chips">
        <button
          type="button"
          className="visual-quick-chip"
          onClick={() =>
            onSelectPreset({
              mode: 'interactive-present',
              prompt:
                'Turn the attached document into an interactive HTML presentation with crisp visual diagrams, speaker notes, and an interactive quiz checkpoint.',
              triggerAttach: true,
            })
          }
        >
          <Presentation size={14} style={{ color: 'var(--accent-amber)' }} />
          <span>InteractivePresent</span>
        </button>

        <button
          type="button"
          className="visual-quick-chip"
          onClick={() =>
            onSelectPreset({
              mode: 'custom-research',
              prompt:
                'Research this topic and build a bespoke interactive HTML workbench tailored to the question (comparison matrix, filterable insights, and verified citations):',
            })
          }
        >
          <Compass size={14} style={{ color: 'var(--accent-emerald)' }} />
          <span>CustomResearch</span>
        </button>

        <button
          type="button"
          className="visual-quick-chip"
          onClick={() =>
            onSelectPreset({
              mode: 'image',
              prompt:
                'A luminous glass observatory perched above misty alpine clouds under a vivid cyan-and-violet aurora borealis, cinematic photography, ultra-detailed',
            })
          }
        >
          <ImageIcon size={14} style={{ color: 'var(--accent-violet-soft)' }} />
          <span>Generate Image</span>
        </button>

        <button
          type="button"
          className="visual-quick-chip"
          onClick={() =>
            onSelectPreset({
              mode: 'chat',
              prompt:
                'Compare global electric vehicle sales by region (China, Europe, US, Rest of World) from 2022 to 2025 and embed an interactive grouped bar chart.',
            })
          }
        >
          <BarChart3 size={14} style={{ color: 'var(--accent-cyan)' }} />
          <span>Interactive Chart</span>
        </button>

        <button
          type="button"
          className="visual-quick-chip"
          onClick={() =>
            onSelectPreset({
              mode: 'chat',
              prompt:
                'Explain how OAuth 2.0 Authorization Code with PKCE works and draw a clear Mermaid sequence flowchart of every step.',
            })
          }
        >
          <GitBranch size={14} style={{ color: 'var(--accent-coral)' }} />
          <span>Architecture Flowchart</span>
        </button>
      </div>
    </section>
  );
};
