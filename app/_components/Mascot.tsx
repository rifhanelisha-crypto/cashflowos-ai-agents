'use client'
import { useState } from 'react'

// "Eli" — Elisha's cartoon buddy. Pure SVG + CSS animations (styles: .mascot in
// globals.css). Moods:
//   happy     — bobs and blinks
//   celebrate — jumps with arms up and confetti (money came in)
//   worried   — sweats and shakes a little (something is overdue)
//   wave      — waves hello (login screen)
//   sleepy    — eyes closed, Zzz (nothing to show yet)
// Tap it and it does a little jump.
export type Mood = 'happy' | 'celebrate' | 'worried' | 'wave' | 'sleepy'

export default function Mascot({ mood = 'happy', size = 96, say }: { mood?: Mood; size?: number; say?: string }) {
  const [boing, setBoing] = useState(0)

  return (
    <div className={`mascot-wrap${say ? ' has-say' : ''}`}>
      {say && <div className="m-say" role="status">{say}</div>}
      <button
        type="button"
        className={`mascot m-${mood}`}
        style={{ width: size, height: size }}
        onClick={() => setBoing(b => b + 1)}
        aria-label="Eli, the Elisha mascot"
      >
        <svg key={boing} className={boing ? 'm-boing' : ''} viewBox="0 0 120 120" width="100%" height="100%" aria-hidden="true">
          <defs>
            <linearGradient id="m-body" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#E89A7C" />
              <stop offset="1" stopColor="#C2603F" />
            </linearGradient>
          </defs>

          {/* shadow on the floor */}
          <ellipse className="m-shadow" cx="60" cy="113" rx="28" ry="4.5" fill="rgba(33,28,22,.14)" />

          <g className="m-body">
            {/* antenna with a coin */}
            <g className="m-antenna">
              <path d="M60 30 Q58 20 62 13" stroke="#8A3E2D" strokeWidth="3" fill="none" strokeLinecap="round" />
              <circle cx="62" cy="11" r="7.5" fill="#F2C14E" stroke="#8A3E2D" strokeWidth="2.5" />
              <text x="62" y="14.2" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#8A3E2D" fontFamily="system-ui, sans-serif">E</text>
            </g>

            {/* arms (behind body) */}
            <g className="m-arm m-arm-l"><path d="M26 70 Q12 66 10 54" stroke="#B85C3E" strokeWidth="8" fill="none" strokeLinecap="round" /></g>
            <g className="m-arm m-arm-r"><path d="M94 70 Q108 66 110 54" stroke="#B85C3E" strokeWidth="8" fill="none" strokeLinecap="round" /></g>

            {/* feet */}
            <ellipse cx="45" cy="106" rx="10" ry="5.5" fill="#A9533F" />
            <ellipse cx="75" cy="106" rx="10" ry="5.5" fill="#A9533F" />

            {/* body */}
            <rect x="20" y="28" width="80" height="78" rx="30" fill="url(#m-body)" stroke="#8A3E2D" strokeWidth="3" />
            <path d="M32 44 Q36 36 46 34" stroke="rgba(255,255,255,.45)" strokeWidth="4" fill="none" strokeLinecap="round" />

            {/* brows (worried only) */}
            <g className="m-brows">
              <path d="M38 50 L52 45" stroke="#5A2A1E" strokeWidth="3" strokeLinecap="round" />
              <path d="M82 50 L68 45" stroke="#5A2A1E" strokeWidth="3" strokeLinecap="round" />
            </g>

            {/* eyes */}
            <g className="m-eyes">
              <ellipse cx="47" cy="62" rx="10" ry="11" fill="#FFFDF9" stroke="#8A3E2D" strokeWidth="2" />
              <ellipse cx="73" cy="62" rx="10" ry="11" fill="#FFFDF9" stroke="#8A3E2D" strokeWidth="2" />
              <g className="m-pupils">
                <circle cx="49" cy="64" r="5" fill="#2B211B" />
                <circle cx="75" cy="64" r="5" fill="#2B211B" />
                <circle cx="50.8" cy="62" r="1.7" fill="#fff" />
                <circle cx="76.8" cy="62" r="1.7" fill="#fff" />
              </g>
            </g>
            {/* closed eyes (sleepy) */}
            <g className="m-closed">
              <path d="M39 63 Q47 69 55 63" stroke="#2B211B" strokeWidth="3" fill="none" strokeLinecap="round" />
              <path d="M65 63 Q73 69 81 63" stroke="#2B211B" strokeWidth="3" fill="none" strokeLinecap="round" />
            </g>

            {/* cheeks */}
            <ellipse cx="36" cy="79" rx="6" ry="3.5" fill="#FF8A80" opacity=".55" />
            <ellipse cx="84" cy="79" rx="6" ry="3.5" fill="#FF8A80" opacity=".55" />

            {/* mouths — one shows per mood */}
            <path className="m-mouth m-mouth-smile" d="M51 81 Q60 90 69 81" stroke="#2B211B" strokeWidth="3" fill="none" strokeLinecap="round" />
            <g className="m-mouth m-mouth-open">
              <path d="M49 79 Q60 97 71 79 Z" fill="#5A2A1E" stroke="#2B211B" strokeWidth="2.5" strokeLinejoin="round" />
              <path d="M54 87 Q60 92 66 87 Q60 84 54 87 Z" fill="#FF8A80" />
            </g>
            <path className="m-mouth m-mouth-wavy" d="M50 86 Q55 81 60 86 Q65 91 70 86" stroke="#2B211B" strokeWidth="3" fill="none" strokeLinecap="round" />
            <ellipse className="m-mouth m-mouth-o" cx="60" cy="85" rx="3.5" ry="2.5" fill="#2B211B" />
          </g>

          {/* extras */}
          <path className="m-sweat" d="M95 38 Q99 46 95 49 Q91 46 95 38 Z" fill="#8FC7F0" stroke="#4A8BC2" strokeWidth="1.5" />
          <g className="m-zzz" fontFamily="system-ui, sans-serif" fontWeight="800" fill="#8A6F5C">
            <text x="92" y="30" fontSize="12">z</text>
            <text x="101" y="20" fontSize="15">Z</text>
          </g>
          <g className="m-confetti">
            <rect x="14" y="20" width="6" height="6" rx="1.5" fill="#F2C14E" />
            <rect x="100" y="16" width="6" height="6" rx="1.5" fill="#5A8CBE" />
            <circle cx="24" cy="8" r="3.5" fill="#4B7A5A" />
            <circle cx="96" cy="4" r="3.5" fill="#E07A5F" />
            <rect x="6" y="40" width="5" height="5" rx="1" fill="#E07A5F" />
            <rect x="110" y="36" width="5" height="5" rx="1" fill="#F2C14E" />
          </g>
        </svg>
      </button>
    </div>
  )
}
