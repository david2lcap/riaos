import { defineModule } from "@riaos/core";

export interface Account {
  id: string;
  householdId: string;
  custodian: string;
  accountNumberMasked: string;
  registration: "individual" | "joint" | "ira" | "roth-ira" | "trust" | "entity" | "401k" | "other";
  taxStatus: "taxable" | "tax-deferred" | "tax-exempt";
  modelId?: string;
  openedAt?: string;
}

export interface Position {
  accountId: string;
  asOf: string;
  symbol: string;
  cusip?: string;
  quantity: number;
  price: number;
  marketValue: number;
  costBasis?: number;
}

export interface Transaction {
  id: string;
  accountId: string;
  tradeDate: string;
  settleDate?: string;
  type: "buy" | "sell" | "dividend" | "interest" | "fee" | "deposit" | "withdrawal" | "transfer-in" | "transfer-out" | "corporate-action";
  symbol?: string;
  quantity?: number;
  amount: number;
}

export interface PerformancePeriod {
  start: string;
  end: string;
  beginningValue: number;
  endingValue: number;
  netFlows: number;
  /** Time-weighted return, net of fees, as a decimal. */
  twrNet: number;
  twrGross: number;
}

/**
 * The `portfolio-accounting.custodian-feed` port: nightly positions/transactions.
 * Providers: schwab, fidelity, pershing, altruist; blackdiamond (read-through during migration).
 */
export interface CustodianFeed {
  fetchAccounts(): Promise<Account[]>;
  fetchPositions(asOf: string): Promise<Position[]>;
  fetchTransactions(from: string, to: string): Promise<Transaction[]>;
}

export const portfolioAccountingModule = defineModule({
  manifest: {
    id: "portfolio-accounting",
    name: "Portfolio Accounting",
    version: "0.0.1",
    status: "planned",
    category: "portfolio",
    description: "Custodian data reconciliation, positions, cost basis, performance (TWR/IRR) and client reporting.",
    integratesWith: ["crm", "billing"],
    ports: [{ name: "custodian-feed", description: "Nightly custodian data", defaultProvider: "schwab" }],
    replaces: ["Black Diamond"],
  },
});
