/**
 * TEST FIXTURES ONLY — synthetic API payloads shaped like X API v2 / embed
 * responses, used to unit-test normalization and the ingest pipeline.
 * Never loaded by the application.
 */
export const xApiSearchResponse = {
  data: [
    {
      id: "1900000000000000001",
      text: "This UGC ad scaled to $40k/day on Meta. Hook breakdown below 👇 @creativeguy https://t.co/media1",
      author_id: "u1",
      created_at: "2026-11-30T15:00:00.000Z",
      lang: "en",
      public_metrics: { like_count: 4200, retweet_count: 310, reply_count: 95, quote_count: 40, bookmark_count: 1800, impression_count: 512000 },
      attachments: { media_keys: ["7_111"] },
      entities: { mentions: [{ username: "creativeguy" }], urls: [{ url: "https://t.co/media1", media_key: "7_111" }] },
    },
    {
      id: "1900000000000000002",
      text: "Look at what this brand is running 🤯",
      author_id: "u2",
      created_at: "2026-12-01T10:00:00.000Z",
      public_metrics: { like_count: 9000, retweet_count: 800, reply_count: 120, quote_count: 30 },
      referenced_tweets: [{ type: "quoted", id: "1900000000000000003" }],
      entities: { mentions: [{ username: "creativeguy" }] },
    },
  ],
  includes: {
    users: [
      { id: "u1", username: "dtcfounder", name: "DTC Founder", profile_image_url: "https://pbs.twimg.com/profile_images/1/a_normal.jpg", description: "Scaling brands with UGC", public_metrics: { followers_count: 21000, following_count: 300 } },
      { id: "u2", username: "mediabuyer", name: "Media Buyer", public_metrics: { followers_count: 80000, following_count: 900 } },
      { id: "u3", username: "skincarebrand", name: "Skincare Brand", public_metrics: { followers_count: 5000, following_count: 10 } },
    ],
    media: [
      {
        media_key: "7_111",
        type: "video",
        preview_image_url: "https://pbs.twimg.com/ext_tw_video_thumb/111/pu/img/a.jpg",
        duration_ms: 42000,
        width: 720,
        height: 1280,
        public_metrics: { view_count: 480000 },
        variants: [
          { content_type: "application/x-mpegURL", url: "https://video.twimg.com/111/pl/a.m3u8" },
          { content_type: "video/mp4", bit_rate: 632000, url: "https://video.twimg.com/111/vid/320x568/low.mp4" },
          { content_type: "video/mp4", bit_rate: 2176000, url: "https://video.twimg.com/111/vid/720x1280/high.mp4" },
          { content_type: "video/mp4", bit_rate: 950000, url: "https://video.twimg.com/111/vid/480x852/mid.mp4" },
        ],
      },
      {
        media_key: "7_333",
        type: "video",
        preview_image_url: "https://pbs.twimg.com/ext_tw_video_thumb/333/a.jpg",
        duration_ms: 30000,
        variants: [{ content_type: "video/mp4", bit_rate: 832000, url: "https://video.twimg.com/333/vid/a.mp4" }],
      },
    ],
    tweets: [
      {
        id: "1900000000000000003",
        text: "POV: you finally found a moisturizer that doesn't break you out https://t.co/m3",
        author_id: "u3",
        created_at: "2026-11-28T10:00:00.000Z",
        public_metrics: { like_count: 140, retweet_count: 4, reply_count: 2, quote_count: 9 },
        attachments: { media_keys: ["7_333"] },
        entities: { urls: [{ url: "https://t.co/m3", media_key: "7_333" }] },
      },
    ],
  },
  meta: { result_count: 2 },
};

export const embedResponse = {
  __typename: "Tweet",
  id_str: "1900000000000000009",
  text: "Founder ad that did 3.1 ROAS https://t.co/abc",
  created_at: "2026-11-20T12:00:00.000Z",
  favorite_count: 2300,
  conversation_count: 41,
  user: { id_str: "u9", name: "Founder", screen_name: "founderx", profile_image_url_https: "https://pbs.twimg.com/profile_images/9/b_normal.png" },
  entities: { user_mentions: [], media: [{ url: "https://t.co/abc" }] },
  mediaDetails: [
    {
      type: "video",
      media_key: "13_999",
      media_url_https: "https://pbs.twimg.com/amplify_video_thumb/999/img/x.jpg",
      original_info: { width: 1080, height: 1920 },
      video_info: { duration_millis: 61000, variants: [{ content_type: "video/mp4", bitrate: 2176000, url: "https://video.twimg.com/999/high.mp4" }] },
    },
  ],
};
