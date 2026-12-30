export interface BetaUser {
  id: string;
  handle: string;
  displayName: string;
  walletAddress: string;
}

export interface BetaSessionResponse {
  user: BetaUser;
  token: string;
}
