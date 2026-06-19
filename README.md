# XanaNode Augment

Notes for a future XanaNode companion project focused on augmenting human understanding across documents, sources, claims, and knowledge substrates.

This repository is intentionally a placeholder. It does not contain implementation code yet.

## Working Purpose

XanaNode Augment is intended to become the assisted-reading, interpretation, and knowledge-shaping layer for the XanaNode ecosystem.

Where the core XanaNode protocol preserves relationships, provenance, lineage, and disagreement, Augment will help authors and readers discover those structures inside source material and turn them into reviewable XanaNode-compatible records.

Initial focus areas may include:

- Reading source documents such as PDFs, web pages, books, articles, transcripts, and notes.
- Extracting candidate concepts, claims, questions, sources, fragments, and relationships.
- Suggesting links, transclusions, trails, knowledge gaps, and provenance records.
- Helping users compare interpretations without collapsing disagreement into a single answer.
- Preparing reviewable substrate packs that can be mounted, imported, or merged through XanaNode Core, Workspace, Studio, and Hugo.

Augment should assist knowledge work without becoming the authority over the knowledge.

## Lineage

The name is a nod to Douglas Engelbart's goal of augmenting human intellect.

The broader lineage includes:

- Vannevar Bush: associative trails and the memory problem described by the Memex.
- Douglas Engelbart: tools for augmenting human intellect and collaborative knowledge work.
- Ted Nelson: hypertext, transclusion, and durable reference across documents.
- Douglas Adams: the cultural idea of language mediation and translation as a playful interface to meaning.
- Richard Dawkins: memes, idea propagation, and the evolution of concepts through culture.

XanaNode Augment is meant to sit in that lineage as a practical assistant for turning documents and conversations into navigable, provenance-aware knowledge structures.

## Relationship to the XanaNode Stack

The expected stack position is:

```text
XanaNode Protocol
  -> XanaNode Core SDK
    -> XanaNode Workspace
      -> XanaNode Augment
```

Augment should use XanaNode Workspace directly.

Workspace carries Core as a submodule, and Core carries the protocol as a submodule:

```text
XanaNode Augment
  vendor/xananode-workspace-repo -> XanaNode Workspace
    vendor/xananode-core -> XanaNode Core SDK
      vendor/xananode-protocol -> XanaNode Protocol
```

XanaNode Hugo is not a required dependency for Augment. Hugo remains the static-site generation and public viewing layer. Augment may produce reviewed substrate records or portable packs that Hugo can render later, but it should not need Hugo in its own dependency tree.

## Likely Responsibilities

Augment should eventually own:

- Source intake workflows.
- Document and fragment analysis.
- Candidate node and relationship generation.
- Human review queues for suggested knowledge structures.
- Assisted comparison between source text, extracted claims, and existing substrate records.
- Optional AI provider integration for extraction, summarization, translation, and interpretation.

Augment should not own:

- The canonical XanaNode protocol.
- Core validation semantics.
- Workspace folder layout and Git workflow rules.
- Studio's primary desktop shell.
- Hugo's static-site rendering layer.

## Design Principles

### Human Review First

Suggestions should remain suggestions until a person accepts them.

Augment should preserve uncertainty, alternative readings, and disagreement rather than forcing clean summaries too early.

### Provenance Before Polish

Every extracted claim, concept, summary, or relationship should remain tied to its source material whenever possible.

The system should prefer a rough but traceable record over a polished but detached one.

### Assistive, Not Authoritative

Augment helps users see candidate structures.

It should not silently decide what is true, what matters, or what belongs in a substrate.

### Compatible by Default

Outputs should be shaped for XanaNode-compatible substrates and packs.

When Augment produces records, they should be reviewable by Workspace, validated by Core, editable in Studio, and publishable through Hugo or future renderers.

## Early Use Case

An early motivating workflow is importing a public-domain or openly licensed philosophy text, such as an OpenStax textbook, then asking Augment to propose:

- chapter and section source nodes
- key concepts
- claims and counterclaims
- philosopher/person nodes
- source fragments
- trails through a topic
- relationships between concepts, claims, and sources
- review questions and knowledge gaps

The result should not be an automatic finished substrate. It should be a structured review workspace that helps a human author decide what to keep.

## Current Status

Planning placeholder.

No implementation files have been added yet.
