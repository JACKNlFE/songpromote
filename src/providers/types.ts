export type ProviderContext = {
  userId: string;
  jobId: string;
  remainingBudgetUsd: number;
  abortSignal: AbortSignal;
  permissions: {
    allowApify: boolean;
    allowSpotifyApi: boolean;
    allowSocialFetch: boolean;
  };
};

export type SearchHit = {
  title: string;
  url: string;
  snippet: string;
  displayedLink?: string;
  date?: string | null;
};

export interface SearchProvider {
  search(query: string, ctx: ProviderContext, opts?: { gl?: string; hl?: string }): Promise<SearchHit[]>;
}

export interface AuthorizedPageProvider {
  fetchPage(url: string, ctx: ProviderContext): Promise<FetchedPage>;
}

export type FetchedPage = {
  url: string;
  finalUrl: string;
  status: number | null;
  text: string;
  links: string[];
  blockedReason: string | null;
  restrictedPointer: boolean;
};
