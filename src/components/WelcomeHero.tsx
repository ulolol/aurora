import React from 'react';
import { Code2, FileText, GraduationCap, Sparkles } from 'lucide-react';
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
          <span>Powered by Gemini 4 Hydrogen</span>
        </div>
        <h1 className="welcome-headline">
          Hello, Explorer
          <br />
          How can Aurora help you today?
        </h1>
        <p className="welcome-sub">
          Stream answers with live Google Search grounding, search 16+ academic databases,
          or launch Deep Research to generate interactive HTML slide decks, dashboards, and PDFs.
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
              Step-by-step Gemini 4 Hydrogen reasoning with adjustable thinking effort.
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
    </section>
  );
};
