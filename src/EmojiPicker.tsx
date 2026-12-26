import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

const choices = [
  ["😊", "Smile"],
  ["🌻", "Sunflower"],
  ["🦋", "Butterfly"],
  ["😎", "Sunglasses"],
  ["🏆", "Trophy"],
  ["🌹", "Rose"],
  ["🐼", "Panda"],
  ["⭐", "Star"],
  ["🦚", "Peacock"],
  ["🥳", "Party face"],
  ["🐯", "Tiger"],
  ["🌈", "Rainbow"],
  ["🙏", "Folded hands"],
  ["🐘", "Elephant"],
  ["🎵", "Music"],
  ["🌸", "Blossom"],
  ["🦁", "Lion"],
  ["🚀", "Rocket"],
  ["💚", "Green heart"],
  ["🎯", "Bullseye"],
];

export default function EmojiPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (emoji: string) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const [atStart, setStart] = useState(true);
  const [atEnd, setEnd] = useState(false);
  const [active, setActive] = useState(0);

  function scroll(direction: number) {
    const el = strip.current!;
    el.scrollBy({ left: direction * el.clientWidth });
  }
  return (
    <div>
      <strong id="emoji-label">Choose an emoji (optional)</strong>
      <div className="emojiPicker">
        <button
          type="button"
          className="icon"
          aria-label="Previous emojis"
          disabled={atStart}
          onClick={() => scroll(-1)}
        >
          <ChevronLeft />
        </button>
        <div
          ref={strip}
          className="emojiStrip"
          role="toolbar"
          aria-labelledby="emoji-label"
          onScroll={({ currentTarget: el }) => {
            setStart(el.scrollLeft <= 1);
            setEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 1);
          }}
          onKeyDown={(event) => {
            let next = active;
            if (event.key === "ArrowRight") next++;
            else if (event.key === "ArrowLeft") next--;
            else if (event.key === "Home") next = 0;
            else if (event.key === "End") next = choices.length - 1;
            else return;
            event.preventDefault();
            const index = (next + choices.length) % choices.length;
            strip.current!.querySelectorAll("button")[index].focus();
          }}
        >
          {choices.map(([emoji, label], index) => (
            <button
              type="button"
              key={emoji}
              aria-label={label}
              aria-pressed={value === emoji}
              tabIndex={index === active ? 0 : -1}
              onFocus={() => setActive(index)}
              onClick={() => onChange(value === emoji ? "" : emoji)}
            >
              {emoji}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="icon"
          aria-label="More emojis"
          disabled={atEnd}
          onClick={() => scroll(1)}
        >
          <ChevronRight />
        </button>
      </div>
    </div>
  );
}
