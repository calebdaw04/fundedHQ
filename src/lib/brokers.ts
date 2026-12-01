/**
 * Brokers integrated with TradingView, as listed on TradingView's brokers page.
 * Source: https://www.tradingview.com/brokers/ · checked 2026-12-01.
 * TradingView's list can differ by country and changes over time; recheck the
 * source before relying on it. Users can always choose "Other" and type a name.
 */
export const TRADINGVIEW_BROKERS_SOURCE = { url: "https://www.tradingview.com/brokers/", checkedOn: "2026-12-01" } as const;

export const TRADINGVIEW_BROKERS: readonly string[] = [
  "Alpaca",
  "AMP Futures",
  "Bitstamp",
  "Clear Street",
  "Coinbase Advanced",
  "Crypto.com Exchange",
  "Dorman Trading",
  "EdgeClear",
  "Fidelity Investments",
  "FOREX.com",
  "Gemini",
  "Interactive Brokers",
  "Investrade",
  "Ironbeam",
  "Kraken",
  "Lightspeed",
  "moomoo",
  "NinjaTrader",
  "OANDA",
  "OKX",
  "Optimus Futures",
  "Plus500US",
  "Public",
  "StoneX",
  "tastyfx",
  "tastytrade",
  "TradeStation",
  "TradeZero",
  "Tradier Brokerage",
  "Tradier Futures",
  "Tradovate",
  "Webull",
  "Webull Pay",
];
