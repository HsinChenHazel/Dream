import { useState, useEffect, useRef } from 'react'
import './App.css'

function App() {
  // State management
  const [dreams, setDreams] = useState([])
  const [cameraRotation, setCameraRotation] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(0)
  const [selectedDream, setSelectedDream] = useState(null)
  const [searchDate, setSearchDate] = useState('')
  const [searchText, setSearchText] = useState('')
  
  // Refs
  const audioContextRef = useRef(null)
  const oscillatorRef = useRef(null)
  const gainNodeRef = useRef(null)
  const sceneRef = useRef(null)

  // Calculate 3D distance between two points
  const distance3D = (pos1, pos2) => {
    const dx = pos1.x - pos2.x
    const dy = pos1.y - pos2.y
    const dz = pos1.z - pos2.z
    return Math.sqrt(dx * dx + dy * dy + dz * dz)
  }

  // Check if a position is too close to existing dreams
  const isPositionValid = (position, existingDreams, minDistance = 150) => {
    if (!existingDreams || existingDreams.length === 0) return true
    if (!position || typeof position.x !== 'number') return false
    
    return existingDreams.every(dream => {
      if (!dream || !dream.position) return true
      if (typeof dream.position.x !== 'number') return true
      
      const dist = distance3D(position, dream.position)
      return dist >= minDistance
    })
  }

  // Generate 3D position for a dream (spherical distribution) without overlapping
  const generatePosition = (id, existingDreams = []) => {
    const MIN_DISTANCE = 250 // Minimum distance between orbs
    const MAX_ATTEMPTS = 500 // More attempts to find empty space
    
    const count = existingDreams.length
    
    // Use true random with Math.random() for better distribution
    // Try multiple random positions until we find one that doesn't overlap
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      // Generate random spherical coordinates
      const r = 250 + Math.random() * 400 // Radius between 250-650
      const theta = Math.random() * Math.PI * 2 // Full circle around
      const phi = Math.random() * Math.PI // Full sphere
      
      const position = {
        x: r * Math.sin(phi) * Math.cos(theta),
        y: r * Math.sin(phi) * Math.sin(theta),
        z: r * Math.cos(phi)
      }
      
      // Check if this position is valid (not overlapping)
      if (isPositionValid(position, existingDreams, MIN_DISTANCE)) {
        return position
      }
    }
    
    // If we couldn't find a valid position after many attempts,
    // use a systematic approach based on count to ensure spacing
    const fallbackR = 300 + (count * 80) // Increase radius with count
    const goldenAngle = 2.399963229728653 // Golden angle in radians
    const fallbackTheta = (count * goldenAngle) % (Math.PI * 2)
    const fallbackPhi = Math.acos(1 - 2 * ((count * 0.618033988749) % 1)) // Distribute evenly
    
    const fallbackPosition = {
      x: fallbackR * Math.sin(fallbackPhi) * Math.cos(fallbackTheta),
      y: fallbackR * Math.sin(fallbackPhi) * Math.sin(fallbackTheta),
      z: fallbackR * Math.cos(fallbackPhi)
    }
    
    // Even if fallback overlaps, return it (better than nothing)
    // The collision detection will try to fix it on next load
    return fallbackPosition
  }

  // Load dreams from localStorage on mount and ensure they have valid positions
  useEffect(() => {
    const savedDreams = localStorage.getItem('dreamOrbs')
    if (savedDreams) {
      try {
        const parsedDreams = JSON.parse(savedDreams)
        
        // Ensure all dreams have valid, non-overlapping positions
        const validatedDreams = []
        
        parsedDreams.forEach((dream) => {
          // If dream doesn't have a position, or if it overlaps with existing dreams, generate a new one
          // Use 200px minimum distance to match generatePosition function
          if (!dream.position || !isPositionValid(dream.position, validatedDreams, 200)) {
            const newPosition = generatePosition(dream.id, validatedDreams)
            validatedDreams.push({
              ...dream,
              position: newPosition
            })
          } else {
            validatedDreams.push(dream)
          }
        })
        
        setDreams(validatedDreams)
      } catch (e) {
        console.error('Failed to load dreams:', e)
      }
    }
  }, [])

  // Save dreams to localStorage whenever dreams change
  useEffect(() => {
    if (dreams.length > 0) {
      localStorage.setItem('dreamOrbs', JSON.stringify(dreams))
    }
  }, [dreams])

  // Handle dream submission
  const handleSubmitDream = (e) => {
    e.preventDefault()
    const formData = new FormData(e.target)
    const text = formData.get('dreamText')
    const date = formData.get('dreamDate')
    const mood = formData.get('mood')
    
    if (!text.trim()) return
    
    const id = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
    const newPosition = generatePosition(id, dreams)
    
    const newDream = {
      id,
      text: text.trim(),
      date,
      mood,
      position: newPosition
    }
    
    setDreams([...dreams, newDream])
    e.target.reset()
  }

  // Camera controls - scroll zoom
  const handleWheel = (e) => {
    e.preventDefault()
    setZoom(prev => {
      const newZoom = prev + e.deltaY * 0.1
      return Math.max(-500, Math.min(500, newZoom))
    })
  }

  // Audio management
  const startAmbientSound = () => {
    if (audioContextRef.current) return
    
    try {
      const audioContext = new (window.AudioContext || window.webkitAudioContext)()
      const oscillator = audioContext.createOscillator()
      const gainNode = audioContext.createGain()
      const filter = audioContext.createBiquadFilter()
      
      oscillator.type = 'sine'
      oscillator.frequency.value = 150
      
      filter.type = 'lowpass'
      filter.frequency.value = 300
      filter.Q.value = 1
      
      gainNode.gain.value = 0
      
      oscillator.connect(filter)
      filter.connect(gainNode)
      gainNode.connect(audioContext.destination)
      
      oscillator.start()
      
      audioContextRef.current = audioContext
      oscillatorRef.current = oscillator
      gainNodeRef.current = gainNode
      
      // Fade in
      const now = audioContext.currentTime
      gainNode.gain.linearRampToValueAtTime(0.15, now + 1)
    } catch (e) {
      console.error('Audio initialization failed:', e)
    }
  }

  const stopAmbientSound = () => {
    if (!audioContextRef.current || !gainNodeRef.current) return
    
    try {
      const now = audioContextRef.current.currentTime
      gainNodeRef.current.gain.linearRampToValueAtTime(0, now + 0.5)
      
      setTimeout(() => {
        if (oscillatorRef.current) {
          oscillatorRef.current.stop()
          oscillatorRef.current = null
        }
        if (audioContextRef.current) {
          audioContextRef.current.close()
          audioContextRef.current = null
        }
        gainNodeRef.current = null
      }, 600)
    } catch (e) {
      console.error('Audio cleanup failed:', e)
    }
  }

  // Handle orb click
  const handleOrbClick = (dream) => {
    setSelectedDream(dream)
    startAmbientSound()
  }

  // Handle modal close
  const handleCloseModal = () => {
    stopAmbientSound()
    setSelectedDream(null)
  }

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      stopAmbientSound()
    }
  }, [])

  // Fuzzy search function
  const fuzzyMatch = (text, query) => {
    if (!query) return true
    const textLower = text.toLowerCase()
    const queryLower = query.toLowerCase()
    return textLower.includes(queryLower)
  }

  // Filter dreams based on search criteria
  const filteredDreams = dreams.filter(dream => {
    // Date filter
    if (searchDate) {
      const dreamDate = new Date(dream.date).toISOString().split('T')[0]
      if (dreamDate !== searchDate) return false
    }
    
    // Text fuzzy search
    if (searchText) {
      if (!fuzzyMatch(dream.text, searchText)) return false
    }
    
    return true
  })

  return (
    <div className="app">
      {/* Dream Input Form */}
      <form className="dream-form" onSubmit={handleSubmitDream}>
        <h2>Capture a Dream</h2>
        <textarea
          name="dreamText"
          placeholder="Describe your dream..."
          required
          rows="4"
        />
        <div className="form-row">
          <input
            type="date"
            name="dreamDate"
            defaultValue={new Date().toISOString().split('T')[0]}
            required
          />
          <select name="mood" required>
            <option value="Calm">Calm</option>
            <option value="Weird">Weird</option>
            <option value="Anxiety">Anxiety</option>
            <option value="Warm">Warm</option>
          </select>
        </div>
        <button type="submit">Capture Dream</button>
      </form>

      {/* Dream Search Form */}
      <div className="dream-search-form">
        <h2>Recall a Dream</h2>
        <input
          type="text"
          placeholder="Search dream text..."
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          className="search-input"
        />
        <input
          type="date"
          value={searchDate}
          onChange={(e) => setSearchDate(e.target.value)}
          className="search-date"
        />
        {(searchDate || searchText) && (
          <button
            type="button"
            onClick={() => {
              setSearchDate('')
              setSearchText('')
            }}
            className="clear-search"
          >
            Clear
          </button>
        )}
        {searchDate || searchText ? (
          <>
            <div className="search-results">
              {filteredDreams.length} dream{filteredDreams.length !== 1 ? 's' : ''} found
            </div>
            {filteredDreams.length > 1 && (
              <div className="dream-results-list">
                {filteredDreams.map((dream) => (
                  <div
                    key={dream.id}
                    className="dream-result-item"
                    onClick={() => handleOrbClick(dream)}
                  >
                    <div className="dream-result-header">
                      <span className={`dream-result-mood mood-${dream.mood.toLowerCase()}`}>
                        {dream.mood}
                      </span>
                      <span className="dream-result-date">
                        {new Date(dream.date).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="dream-result-text">
                      {dream.text.length > 100 
                        ? `${dream.text.substring(0, 100)}...` 
                        : dream.text}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : null}
      </div>

      {/* Dream Space */}
      <div
        className="dream-space"
        onWheel={handleWheel}
      >
        <div className="starfield"></div>
        <div
          className="scene"
          ref={sceneRef}
          style={{
            transform: `
              perspective(1000px)
              rotateX(${cameraRotation.x}deg)
              rotateY(${cameraRotation.y}deg)
              translateZ(${zoom}px)
            `
          }}
        >
          {filteredDreams.map((dream) => (
            <GlassOrb
              key={dream.id}
              dream={dream}
              onClick={() => handleOrbClick(dream)}
            />
          ))}
        </div>
        <div className="hint">
          Scroll to zoom • Click an orb to wake it
        </div>
      </div>

      {/* Dream Viewer Modal */}
      {selectedDream && (
        <div className="modal-overlay" onClick={handleCloseModal}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <button className="close-button" onClick={handleCloseModal}>×</button>
            <div className="modal-header">
              <span className={`mood-badge mood-${selectedDream.mood.toLowerCase()}`}>
                {selectedDream.mood}
              </span>
              <span className="dream-date">{new Date(selectedDream.date).toLocaleDateString()}</span>
            </div>
            <div className="dream-text">{selectedDream.text}</div>
          </div>
        </div>
      )}
    </div>
  )
}

// Glass Orb Component
function GlassOrb({ dream, onClick }) {
  const { position, mood } = dream
  
  // Safety check: ensure position exists
  if (!position || typeof position.x !== 'number') {
    console.error('Dream missing position:', dream.id)
    return null
  }
  
  // Calculate depth-based effects
  const depth = position.z
  const scale = Math.max(0.3, 1 - Math.abs(depth) / 1000)
  const blur = Math.max(0, Math.abs(depth) / 50)
  const opacity = Math.max(0.4, 1 - Math.abs(depth) / 800)

  return (
    <div
      className={`glass-orb mood-${mood.toLowerCase()}`}
      style={{
        transform: `translate3d(${position.x}px, ${position.y}px, ${position.z}px) scale(${scale})`,
        filter: `blur(${blur}px)`,
        opacity
      }}
      onClick={onClick}
    >
      <div className="orb-inner">
        <div className="orb-core"></div>
        <div className="orb-glow"></div>
        <div className="orb-highlight"></div>
        <div className="orb-rim"></div>
      </div>
    </div>
  )
}

export default App

