import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Presentation,
  Printer,
  X,
} from 'lucide-react';
import { ReportFormat, ReportTheme, ResearchReportData } from '../types/aurora';
import { buildSlideDeckHtml } from '../lib/generators/slideDeckGenerator';
import { buildInteractiveReportHtml } from '../lib/generators/interactiveReportGenerator';
import {
  buildPdfReportHtml,
  downloadPdfReport,
  openPrintPdfWindow,
} from '../lib/generators/pdfReportGenerator';
import {
  downloadTextFile,
  openHtmlInNewTab,
  slugifyFilename,
} from '../lib/generators/shared';

interface ArtifactStudioModalProps {
  report: ResearchReportData | null;
  initialFormat: ReportFormat;
  initialTheme: ReportTheme;
  onClose: () => void;
}

export const ArtifactStudioModal: React.FC<ArtifactStudioModalProps> = ({
  report,
  initialFormat,
  initialTheme,
  onClose,
}) => {
  const [format, setFormat] = useState<ReportFormat>(initialFormat);
  const [theme, setTheme] = useState<ReportTheme>(initialTheme);
  const [pdfBusy, setPdfBusy] = useState(false);

  useEffect(() => {
    setFormat(initialFormat);
    setTheme(initialTheme);
  }, [initialFormat, initialTheme, report?.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const compiledHtml = useMemo(() => {
    if (!report) return '';
    if (format === 'slides') return buildSlideDeckHtml(report, theme);
    if (format === 'report') return buildInteractiveReportHtml(report, theme);
    return buildPdfReportHtml(report, theme);
  }, [report, format, theme]);

  if (!report) return null;

  const handleDownloadHtml = () => {
    const suffix = format === 'slides' ? 'deck' : format === 'report' ? 'report' : 'printable';
    downloadTextFile(`${slugifyFilename(report.title)}-${suffix}.html`, compiledHtml);
  };

  const handleDownloadPdf = async () => {
    if (pdfBusy) return;
    setPdfBusy(true);
    try {
      await downloadPdfReport(report, theme);
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <div
      className="modal-overlay studio-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Aurora Artifact Studio"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="studio-modal">
        <div className="studio-toolbar">
          <div className="studio-toolbar-left">
            <div className="mode-pills">
              <button
                type="button"
                className={`mode-pill ${format === 'slides' ? 'active research' : ''}`}
                onClick={() => setFormat('slides')}
              >
                <Presentation size={13} />
                <span>HTML Slide Deck</span>
              </button>
              <button
                type="button"
                className={`mode-pill ${format === 'report' ? 'active' : ''}`}
                onClick={() => setFormat('report')}
              >
                <FileSpreadsheet size={13} />
                <span>Interactive Report</span>
              </button>
              <button
                type="button"
                className={`mode-pill ${format === 'pdf' ? 'active' : ''}`}
                onClick={() => setFormat('pdf')}
              >
                <FileText size={13} />
                <span>PDF Report</span>
              </button>
            </div>

            {format !== 'pdf' && (
              <select
                className="composer-select"
                value={theme}
                onChange={(e) => setTheme(e.target.value as ReportTheme)}
                aria-label="Artifact color theme"
              >
                <option value="aurora-cobalt">Theme: Aurora Cobalt</option>
                <option value="editorial-ivory">Theme: Editorial Ivory</option>
                <option value="obsidian-mono">Theme: Obsidian Mono</option>
              </select>
            )}
          </div>

          <div className="studio-toolbar-right">
            <button type="button" className="btn-ghost" onClick={handleDownloadHtml}>
              <Download size={14} />
              <span>Download .html</span>
            </button>

            <button
              type="button"
              className="btn-primary"
              onClick={handleDownloadPdf}
              disabled={pdfBusy}
            >
              <Download size={14} />
              <span>{pdfBusy ? 'Generating PDF...' : 'Download .pdf'}</span>
            </button>

            <button
              type="button"
              className="btn-ghost"
              onClick={() => openPrintPdfWindow(report, theme)}
              title="Open system print dialog for crisp vector PDF"
            >
              <Printer size={14} />
              <span>Print PDF</span>
            </button>

            <button
              type="button"
              className="btn-ghost"
              onClick={() => openHtmlInNewTab(compiledHtml)}
              title="Open standalone artifact in new browser tab"
            >
              <ExternalLink size={14} />
              <span>New Tab</span>
            </button>

            <button
              type="button"
              className="glass-icon-btn glass-icon-btn--md"
              onClick={onClose}
              aria-label="Close Artifact Studio"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <iframe
          className="studio-iframe"
          sandbox="allow-scripts allow-modals allow-popups allow-popups-to-escape-sandbox"
          srcDoc={compiledHtml}
          title={`${report.title} — Aurora Artifact Preview`}
        />
      </div>
    </div>
  );
};
