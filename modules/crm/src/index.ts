import { defineModule } from "@riaos/core";

/** A household is the primary client unit: the people, entities and accounts managed together. */
export interface Household {
  id: string;
  name: string;
  status: "prospect" | "client" | "former";
  primaryAdvisorId?: string;
  serviceTier?: string;
  members: HouseholdMember[];
  tags: string[];
  createdAt: string;
}

export interface HouseholdMember {
  contactId: string;
  role: "primary" | "spouse" | "dependent" | "trust" | "entity" | "other";
}

export interface Contact {
  id: string;
  kind: "person" | "entity";
  firstName?: string;
  lastName?: string;
  entityName?: string;
  emails: { address: string; label?: string }[];
  phones: { number: string; label?: string }[];
  dateOfBirth?: string;
  /** Professionals and relatives outside the household (CPA, attorney, children). */
  relationships: { contactId: string; type: string }[];
}

export interface Note {
  id: string;
  householdId: string;
  authorId: string;
  body: string;
  kind: "note" | "meeting" | "call" | "email";
  occurredAt: string;
}

/**
 * The `crm.records` port. Providers:
 *  - native     RIAos-owned store (target end state)
 *  - wealthbox  adapter, for firms still on Wealthbox during migration
 *  - redtail, salesforce  future adapters
 */
export interface CrmRecords {
  getHousehold(id: string): Promise<Household | undefined>;
  searchHouseholds(q: { text?: string; status?: Household["status"]; advisorId?: string }): Promise<Household[]>;
  upsertHousehold(h: Omit<Household, "id" | "createdAt"> & { id?: string }): Promise<Household>;
  getContact(id: string): Promise<Contact | undefined>;
  upsertContact(c: Omit<Contact, "id"> & { id?: string }): Promise<Contact>;
  listNotes(householdId: string): Promise<Note[]>;
  addNote(n: Omit<Note, "id">): Promise<Note>;
}

export const crmModule = defineModule({
  manifest: {
    id: "crm",
    name: "CRM",
    version: "0.0.1",
    status: "planned",
    category: "relationship",
    description: "Households, contacts, relationships and the client activity timeline.",
    ports: [{ name: "records", description: "System of record for clients", defaultProvider: "native" }],
    replaces: ["Wealthbox"],
  },
});
