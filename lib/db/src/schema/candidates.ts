import { pgTable, text, serial, timestamp, integer, real, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { sessionsTable } from "./sessions";

export const candidatesTable = pgTable("candidates", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id").notNull().references(() => sessionsTable.id, { onDelete: "cascade" }),
  kind: text("kind").notNull().default("node"),
  nodeType: text("node_type"),
  relationshipType: text("relationship_type"),
  title: text("title").notNull(),
  summary: text("summary"),
  sourceFragment: text("source_fragment"),
  confidence: real("confidence").notNull().default(0.8),
  status: text("status").notNull().default("pending"),
  reviewNote: text("review_note"),
  fromCandidateId: integer("from_candidate_id"),
  toCandidateId: integer("to_candidate_id"),
  evidence: jsonb("evidence"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertCandidateSchema = createInsertSchema(candidatesTable).omit({
  id: true,
  createdAt: true,
});
export type InsertCandidate = z.infer<typeof insertCandidateSchema>;
export type Candidate = typeof candidatesTable.$inferSelect;
