import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'

export const Route = createFileRoute('/')({ component: WelcomePage })

function WelcomePage() {
  const [typedText, setTypedText] = useState('')
  const fullText = 'Autonomous AI Protection Layer for Digital Truth'
  
  useEffect(() => {
    let index = 0
    const timer = setInterval(() => {
      if (index <= fullText.length) {
        setTypedText(fullText.slice(0, index))
        index++
      } else {
        clearInterval(timer)
      }
    }, 50)
    
    return () => clearInterval(timer)
  }, [])

  return (
    <div className="fixed inset-0 flex items-center justify-center overflow-hidden">
      {/* Cover page as background */}
      <div 
        className="absolute inset-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: 'url(/cover-page.png)' }}
      />
      
      {/* Dark overlay for better text readability */}
      <div className="absolute inset-0 bg-black/40" />

      <div className="relative z-10 max-w-5xl mx-auto px-8 text-center">
        {/* Main heading with typing effect and gradient */}
        <h1 className="text-4xl md:text-6xl font-bold mb-6 min-h-[180px] flex items-center justify-center">
          <span className="bg-gradient-to-r from-purple-500 via-blue-400 to-cyan-300 bg-clip-text text-transparent drop-shadow-lg">
            {typedText}
            <span className="animate-pulse">|</span>
          </span>
        </h1>

        {/* Amazon Nova logo */}
        <div className="flex justify-center mb-8">
          <img 
            src="/amazon-nova-logo.png" 
            alt="Amazon Nova" 
            className="h-10 object-contain opacity-90"
          />
        </div>

        {/* Description */}
        <p className="text-white text-base md:text-lg max-w-2xl mx-auto mb-12 leading-relaxed drop-shadow-lg">
          Real-time deepfake detection across social media. Autonomous AI agents verify content authenticity 
          as you scroll, with blockchain-anchored proof. Protection is ambient, automatic, and invisible.
        </p>

        {/* Continue button */}
        <Link to="/dashboard">
          <button className="group relative overflow-hidden">
            <img 
              src="/continue-btn.png" 
              alt="Continue" 
              className="h-14 object-contain transition-transform group-hover:scale-105"
            />
          </button>
        </Link>
      </div>
    </div>
  )
}
