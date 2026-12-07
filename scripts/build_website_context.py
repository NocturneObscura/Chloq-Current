"""Build the public-claims website brief; no private data or model execution."""
from pathlib import Path
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.units import inch
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, PageBreak
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "output/pdf/chloq-product-website-context.pdf"
DEST.parent.mkdir(parents=True, exist_ok=True)
styles = getSampleStyleSheet()
pdfmetrics.registerFont(TTFont("BriefSans", "/usr/share/fonts/liberation-sans-fonts/LiberationSans-Regular.ttf"))
pdfmetrics.registerFont(TTFont("BriefSans-Bold", "/usr/share/fonts/liberation-sans-fonts/LiberationSans-Bold.ttf"))
pdfmetrics.registerFontFamily("BriefSans", normal="BriefSans", bold="BriefSans-Bold")
styles.add(ParagraphStyle("BriefTitle", fontName="BriefSans-Bold", fontSize=26,
                         leading=31, textColor=colors.HexColor("#153D44"), spaceAfter=20))
styles.add(ParagraphStyle("BriefHeading", fontName="BriefSans-Bold", fontSize=13,
                         leading=17, spaceBefore=15, spaceAfter=7,
                         textColor=colors.HexColor("#153D44")))
styles.add(ParagraphStyle("BriefBody", fontName="BriefSans", fontSize=10.5,
                         leading=16, spaceAfter=10, alignment=TA_LEFT))
styles.add(ParagraphStyle("BriefLabel", fontName="BriefSans-Bold", fontSize=9,
                         leading=13, textColor=colors.HexColor("#557277"), spaceAfter=10))
story = []

def p(text):
    story.append(Paragraph(text, styles["BriefBody"]))

def h(text):
    story.append(Paragraph(text, styles["BriefHeading"]))

def page(number, title, label):
    if number > 1:
        story.append(PageBreak())
    story.append(Paragraph(label.upper(), styles["BriefLabel"]))
    story.append(Paragraph(title, styles["BriefTitle"]))

page(1, "CHLOQ<br/>Product website context", "Owner brief / 4 October 2026")
p("A factual copy brief for the product website owner. The website is your work; "
  "the engineering scope remains CHLOQ's laptop-first research and core infrastructure.")
h("Product direction")
p("CHLOQ is a local-first hybrid reasoning project: coordinate local language models, "
  "bounded tools and intentional cloud assistance under explicit resource and privacy policies. "
  "The immediate goal is reliable, high-quality reasoning on the current laptop, "
  "not universal-device support or a guaranteed 9B speed claim.")
h("Audience and value proposition")
p("People who want visibility into where work executes, resource-aware local AI and "
  "deliberate rather than hidden cloud use. Position around transparent orchestration "
  "and measured reliability, not parameter counts alone.")
h("Suggested early-stage hero copy")
p("<b>Local-first reasoning. Deliberate cloud assistance.</b><br/>"
  "CHLOQ explores resource-aware AI workflows with explicit execution boundaries "
  "and evidence-backed capability claims.")
p("Suggested call to action: <b>Follow development</b> or <b>Join the waitlist</b>. "
  "Do not imply a production download, public license or release date until those "
  "decisions and acceptance gates are complete.")
h("Current status")
p("Development prototype. Phase 1 is research-led and core acceptance remains incomplete. "
  "A website may explain the direction now, but must not describe unfinished research "
  "as an already-shipped advantage.")

page(2, "What exists - and what is not proved", "Capabilities / evidence boundary")
h("Implemented foundations")
p("Browser interface and local Node backend; bounded local-worker scheduling, "
  "resource admission and a reservation ledger; local/cloud routing policies; "
  "opt-in structured arithmetic, linear units and classical kinetic-energy tools; "
  "separate execution state and verification verdict; application-level private "
  "request handling. Laya's learned routing candidate remains shadow-only.")
h("Measured evidence, not marketing scores")
p("Recent source and mirror software suites passed 209 and 167 Node tests respectively, "
  "with contract checks. Eight deterministic live checks passed. Those demonstrate "
  "limited software/tool behavior, not high-end model reasoning or universal reliability.")
p("Granite's developmental 50-case review found 15 adequate, 6 partial and 29 failed "
  "answers; 47 completed and 3 capped. Historical Qwen 1.7B results were 27 adequate, "
  "5 partial and 18 failed. These unblinded runs are not a controlled model ranking.")
p("A compact six-case Qwen planner pilot completed all cases in one configuration "
  "but only two were adequate. Faster execution alone did not fix intent preservation. "
  "Fast 9B acceptance has not passed.")
h("Architecture explanation for the website")
p("Observe hardware and request policy; check admissibility and reserve resources; "
  "plan or preserve the intact task; execute supported local work or allowed "
  "cloud work; validate outputs and report limitations. Parallel independent work "
  "must respect dependencies and local resource serialization.")
h("Do not conflate")
p("A completed request with a correct answer; a calculator with intrinsic model "
  "reasoning; a model file on disk with safe runtime availability; shadow routing "
  "with an active learned controller; a short live check with sustained acceptance.")

page(3, "Privacy and honest website claims", "Boundaries / FAQ")
h("Privacy statement")
p("Private request mode is an application-level local-only boundary. It avoids "
  "the application's cloud/search paths and request trace persistence, subject to "
  "verified owned-runtime requirements and available capacity. Unsupported private "
  "requests must refuse rather than silently use cloud.")
p("This is not an OS sandbox, secure-erasure guarantee, private-file vault or "
  "protection against every extension, screenshot, swap page or unrelated process. "
  "Normal hybrid mode may use network services. Do not call the entire product "
  "always offline or claim 100% privacy/security.")
h("FAQ: Can it run a 9B model fast on 8 GB RAM?")
p("That is an unpassed research target, not a supported promise. Small-model "
  "quality, memory-safe configurations and bounded reasoning techniques are being "
  "evaluated. SSD swap is not credited as physical admission capacity.")
h("FAQ: Is Laya trained and controlling execution?")
p("Not as a validated production learning system. Its current learned candidate "
  "is shadow-only; synthetic accuracy alone did not beat the majority baseline. "
  "Hardware heuristics are explicitly uncalibrated and do not predict intelligence.")
h("Claims to avoid")
p("'Works on every device'; 'frontier reasoning locally'; '100% correct'; 'fully "
  "autonomous and foolproof'; 'lossless model compression'; 'all features finished'; "
  "'9B at 5 tokens/s verified'; or 'five uninterrupted hours' based on scheduled runs.")
h("Distribution and licensing")
p("Check the project license and every model's separate license before distributing "
  "binaries or weights. Download permission and a public model card are not a blanket "
  "redistribution license. No model binaries or credentials belong in website assets.")

page(4, "Phased release and next evidence", "Roadmap / clearly planned")
h("Phase 1 - research-led laptop core")
p("Freeze evaluation; audit Laya labels; test planner fidelity, constrained output "
  "and vetted procedure exemplars; compare bounded thinking and runtime memory "
  "settings. Then validate fallback, dependencies, cancellation, privacy, sustained "
  "resource behavior and diverse live scenarios. Release only scoped capabilities "
  "that meet declared gates.")
h("Later phases - not current features")
p("<b>Phase 2:</b> validated model-selected tools, graph workflows and safe retrieval.<br/>"
  "<b>Phase 3:</b> session memory, deliberate Obsidian/RAG integration and private-workspace features.<br/>"
  "<b>Phase 4:</b> specialists, measured routing learning and gated distillation/MoE experiments.<br/>"
  "<b>Phase 5:</b> portability after laptop acceptance.")
p("Every later feature still needs its own safety and quality validation. Optional "
  "unanswered research does not block a scoped release; unmet acceptance gates do.")
h("Recommended website sections")
p("Positioning; how hybrid execution works; implemented versus planned capabilities; "
  "privacy boundaries; measured-results notes; roadmap; development updates; FAQ; "
  "licensing and contact/waitlist. Publish dated evidence rather than subjective ratings.")
h("Internal records for updating copy")
p("README.md; ARCHITECTURE_INTENT.md; PRIVACY_BOUNDARY.md; "
  "docs/LAPTOP_CORE_ACCEPTANCE_PLAN.md; docs/PHASE1_RESEARCH_BACKLOG.md; "
  "docs/HYBRID_READINESS_2026_10_04.md; docs/QWEN_PLANNER_PILOT_2026_10_04.md. "
  "This brief is a summary, not an exhaustive historical transcript or release certification.")

def footer(canvas, doc):
    canvas.saveState()
    canvas.setStrokeColor(colors.HexColor("#D7E3E4"))
    canvas.line(48, 43, 547, 43)
    canvas.setFont("BriefSans", 8)
    canvas.setFillColor(colors.HexColor("#557277"))
    canvas.drawString(48, 29, "CHLOQ | Website owner brief | Prototype / acceptance incomplete")
    canvas.drawRightString(547, 29, str(doc.page))
    canvas.restoreState()

SimpleDocTemplate(str(DEST), pagesize=(595.28, 841.89), leftMargin=48,
                  rightMargin=48, topMargin=43, bottomMargin=58,
                  title="CHLOQ Product Website Context", author="CHLOQ project").build(
                      story, onFirstPage=footer, onLaterPages=footer)
print(DEST)
