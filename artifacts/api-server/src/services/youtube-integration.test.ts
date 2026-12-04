import assert from "node:assert/strict";
import test from "node:test";
import {
  hashYouTubeOAuthState,
  mapYouTubeCommentThreads,
} from "./youtube-integration";

test("YouTube comment mapping keeps only valid top-level comments and safe source links", () => {
  const mapped = mapYouTubeCommentThreads(
    [
      {
        snippet: {
          videoId: "video_123",
          topLevelComment: {
            id: "comment-456",
            snippet: {
              textOriginal: "  Can you share the price?  ",
              authorDisplayName: "Viewer name",
            },
          },
        },
      },
      {
        snippet: {
          videoId: "video_123",
          topLevelComment: {
            id: "empty-comment",
            snippet: { textOriginal: "   " },
          },
        },
      },
      {
        snippet: {
          videoId: "invalid/video",
          topLevelComment: {
            id: "bad-link",
            snippet: { textOriginal: "Not eligible" },
          },
        },
      },
      { snippet: { videoId: "video_123" } },
    ],
    "channel_789",
  );

  assert.deepEqual(mapped, [
    {
      providerId: "comment-456",
      channelId: "channel_789",
      videoId: "video_123",
      authorDisplayName: "Viewer name",
      text: "Can you share the price?",
      sourceUrl:
        "https://www.youtube.com/watch?v=video_123&lc=comment-456",
    },
  ]);
  assert.equal("authorChannelId" in mapped[0]!, false);
});

test("YouTube OAuth state hashes do not expose the original state", () => {
  const state = "random-state-value";
  const hash = hashYouTubeOAuthState(state);

  assert.notEqual(hash, state);
  assert.equal(hash.length, 64);
  assert.equal(hashYouTubeOAuthState(state), hash);
  assert.notEqual(hashYouTubeOAuthState("another-state"), hash);
});
