import { BootSequence } from '@/components/animations/BootSequence'
import { FinalCta } from '@/components/landing/FinalCta'
import { Hero } from '@/components/landing/Hero'
import { HowItWorks } from '@/components/landing/HowItWorks'
import { IndexMarketsSection } from '@/components/landing/IndexMarketsSection'
import { IntelligenceLayer } from '@/components/landing/IntelligenceLayer'
import { NarrativeGrid } from '@/components/landing/NarrativeGrid'
import { QuantIntelligence } from '@/components/landing/QuantIntelligence'
import { TokenBlock } from '@/components/landing/TokenBlock'
import { LandingNav } from '@/components/layout/LandingNav'
import { SiteFooter } from '@/components/layout/SiteFooter'

/* Hides the page until the boot sequence decides whether to play, so a first visit never flashes the landing
   before the black screen. The attribute is cleared by the boot component, or after 20 s no matter what. */
const BOOT_GATE = `(function(){try{if(sessionStorage.getItem('navreos:booted')==='1'||matchMedia('(prefers-reduced-motion: reduce)').matches)return;document.documentElement.setAttribute('data-boot','pending');setTimeout(function(){if(document.documentElement.getAttribute('data-boot')==='pending')document.documentElement.setAttribute('data-boot','done')},20000)}catch(e){}})()`

export default function Page() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: BOOT_GATE }} />
      <style>{`[data-boot='pending'] #landing{visibility:hidden}`}</style>
      <BootSequence />
      <div id="landing">
        <LandingNav />
        <main>
          <Hero />
          <IntelligenceLayer />
          <IndexMarketsSection />
          <NarrativeGrid />
          <HowItWorks />
          <QuantIntelligence />
          <TokenBlock />
          <FinalCta />
        </main>
        <SiteFooter />
      </div>
    </>
  )
}
