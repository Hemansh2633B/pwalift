import { Hero } from '@/components/home/Hero'
import { HowItWorks } from '@/components/home/HowItWorks'
import { FeaturedAnimals } from '@/components/home/FeaturedAnimals'
import { Transparency } from '@/components/home/Transparency'
import { ImpactStats } from '@/components/home/ImpactStats'
import { DocumentTitle } from '@/components/layout/DocumentTitle'

export default function HomePage() {
  return (
    <>
      <DocumentTitle title="Every photo can help a paw move forward" />
      <Hero />
      <HowItWorks />
      <FeaturedAnimals />
      <Transparency />
      <ImpactStats />
    </>
  )
}
