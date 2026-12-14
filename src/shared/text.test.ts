import { describe, expect, it } from "vitest";
import { displayTitle, isChristmasSong, isTextAnswerCorrect, normalizeKey, parsePlaylistId } from "./text";

describe("displayTitle", () => {
  it("removes featured artists", () => {
    expect(displayTitle("Dracula (with JENNIE)")).toBe("Dracula");
    expect(displayTitle("7 Seconds (feat. Neneh Cherry)")).toBe("7 Seconds");
    expect(displayTitle("Song [ft. Someone]")).toBe("Song");
  });

  it("keeps other brackets", () => {
    expect(displayTitle("Rhythm Is A Dancer (12'' Version)")).toBe("Rhythm Is A Dancer (12'' Version)");
  });
});

describe("normalizeKey", () => {
  it("treats versions and remasters as the same song", () => {
    expect(normalizeKey("Get Lucky (Radio Edit)")).toBe(normalizeKey("Get Lucky"));
    expect(normalizeKey("Bohemian Rhapsody - Remastered 2011")).toBe(normalizeKey("Bohemian Rhapsody"));
  });

  it("ignores case, accents and punctuation", () => {
    expect(normalizeKey("Beyoncé")).toBe(normalizeKey("BEYONCE"));
    expect(normalizeKey("Guns N' Roses")).toBe("guns n roses");
    expect(normalizeKey("Simon & Garfunkel")).toBe(normalizeKey("Simon and Garfunkel"));
  });
});

describe("parsePlaylistId", () => {
  it("reads ids from links and bare numbers", () => {
    expect(parsePlaylistId("https://www.deezer.com/de/playlist/16091104583")).toBe(16091104583);
    expect(parsePlaylistId("https://www.deezer.com/playlist/1234567?utm=x")).toBe(1234567);
    expect(parsePlaylistId(" 908622995 ")).toBe(908622995);
  });

  it("rejects other links", () => {
    expect(parsePlaylistId("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M")).toBeNull();
    expect(parsePlaylistId("hello")).toBeNull();
  });
});

describe("isChristmasSong", () => {
  it("finds Christmas songs by title or album", () => {
    expect(isChristmasSong("All I Want for Christmas Is You", "Merry Christmas")).toBe(true);
    expect(isChristmasSong("Last Christmas")).toBe(true);
    expect(isChristmasSong("Rockin' Around The Christmas Tree")).toBe(true);
    expect(isChristmasSong("Santa Tell Me")).toBe(true);
    expect(isChristmasSong("Underneath the Tree", "Wrapped in Red")).toBe(true);
    expect(isChristmasSong("Feliz Navidad")).toBe(true);
    expect(isChristmasSong("In der Weihnachtsbäckerei")).toBe(true);
    expect(isChristmasSong("Snowman", "Everyday Is Christmas")).toBe(true);
  });

  it("leaves ordinary songs alone", () => {
    expect(isChristmasSong("Santa Monica", "Everclear")).toBe(false);
    expect(isChristmasSong("Holly", "Holly Humberstone")).toBe(false);
    expect(isChristmasSong("Snow (Hey Oh)", "Stadium Arcadium")).toBe(false);
    expect(isChristmasSong("The Fate of Ophelia", "The Life of a Showgirl")).toBe(false);
  });
});

describe("isTextAnswerCorrect", () => {
  const ok = (input: string, ...accepted: string[]) => expect(isTextAnswerCorrect(input, accepted)).toBe(true);
  const no = (input: string, ...accepted: string[]) => expect(isTextAnswerCorrect(input, accepted)).toBe(false);

  it("ignores case, accents, punctuation and spaces", () => {
    ok("ac dc", "AC/DC");
    ok("acdc", "AC/DC");
    ok("beyonce", "Beyoncé");
    ok("mrs robinson", "Mrs. Robinson");
    ok("cro", "CRO");
  });

  it("ignores version suffixes, feat. and a leading The", () => {
    ok("Wonderful Christmastime", "Wonderful Christmastime (Edited Version / Remastered 2011)");
    ok("Africa", "Africa - Remastered 2019");
    ok("Beatles", "The Beatles");
    ok("the killers", "The Killers");
    ok("California Love", "California Love (feat. Dr. Dre)");
  });

  it("accepts the text in brackets when it belongs to the title", () => {
    ok("I can't get no satisfaction", "(I Can't Get No) Satisfaction");
    ok("Satisfaction", "(I Can't Get No) Satisfaction");
  });

  it("treats &, and and und alike and forgives missing ones", () => {
    ok("Simon and Garfunkel", "Simon & Garfunkel");
    ok("simon garfunkel", "Simon & Garfunkel");
    ok("Rock n Roll", "Rock 'n' Roll");
  });

  it("allows a few typos on longer answers", () => {
    ok("Ed Sheran", "Ed Sheeran");
    ok("Smells like teen sprit", "Smells Like Teen Spirit");
    ok("Rihana", "Rihanna");
    ok("Mariah Cary", "Mariah Carey");
    ok("Bohemain Rhapsody", "Bohemian Rhapsody");
  });

  it("accepts any of the accepted labels, e.g. a featured artist", () => {
    ok("Dr Dre", "2Pac", "Dr. Dre");
  });

  it("rejects wrong or empty answers", () => {
    no("", "Muse");
    no("   ", "Muse");
    no("Mus", "Muse");
    no("Blur", "Muse");
    no("Oasis", "Muse");
    no("Eminem", "Ed Sheeran");
    no("Sie", "Sido");
    no("Yellow", "Hello");
    no("Taylor", "Taylor Swift");
  });
});
