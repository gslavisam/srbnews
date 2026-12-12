declare module 'google-news-url-decoder' {
  export interface GoogleNewsDecodeResult {
    status: boolean;
    decoded_url?: string;
    message?: string;
  }

  export class GoogleDecoder {
    decode(url: string): Promise<GoogleNewsDecodeResult>;
    decodeBatch(urls: string[]): Promise<GoogleNewsDecodeResult[]>;
  }
}
