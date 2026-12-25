import { describe, expect, it } from "vitest";
import { plainText, splitMessages, splitPost } from "./post-writer";

describe("splitPost", () => {
  it("keeps the tips out of what gets pasted", () => {
    const { post, tips } = splitPost("**Big news**\n\n- Bolted to studs\n\n## Pro-Tips\n- Post at **6pm**\n2. Add a photo");
    expect(post).toBe("Big news\n\n• Bolted to studs");
    expect(tips).toEqual(["Post at 6pm", "Add a photo"]);
  });
  it("handles a bold tips heading and none at all", () => {
    expect(splitPost("Hi\n\n**Pro Tips:**\n- One")).toEqual({ post: "Hi", tips: ["One"] });
    expect(splitPost("Just a post")).toEqual({ post: "Just a post", tips: [] });
  });
});

it("keeps Instagram hashtags in the post", () => {
  const { post, tips } = splitPost("New wall in Omaha.\n\n---\n### Pro-Tips for Posting:\n- Lead with the photo\n\n### Hashtags\n#garageorganization #omaha\n#homeimprovement");
  expect(post).toBe("New wall in Omaha.\n\n#garageorganization #omaha\n#homeimprovement");
  expect(tips).toEqual(["Lead with the photo"]);
});

describe("splitMessages", () => {
  it("names each version and pulls out the tips", () => {
    const r = splitMessages("Intro\n## Version A — Direct + Offer\nHey\n\n## Version C — No Pressure\nNo rush\n\n## Group Post Version\nHi all\n\n## Sending Tips\n- Send at 6pm");
    expect(r.messages).toEqual([
      { title: "Straight to it", text: "Hey" },
      { title: "No pressure", text: "No rush" },
      { title: "To post in a group", text: "Hi all" },
    ]);
    expect(r.tips).toEqual(["Send at 6pm"]);
  });
  it("still shows the text when the format is unexpected", () => {
    expect(splitMessages("Hey there")).toEqual({ messages: [{ title: "Message", text: "Hey there" }], tips: [] });
  });
});

it("plainText keeps link addresses", () => {
  expect(plainText("[Book](https://x.co)")).toBe("Book\nhttps://x.co");
});
