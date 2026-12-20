/**
 * /compare and /compare/<a>-vs-<b> — prerendered from seoCatalog.comparePairs.
 * Nothing on these pages is hard-coded to a specific matchup.
 */

import React from 'react'
import { Link, useParams } from 'react-router-dom'

import {
  getComparePairBySlug,
  seoCatalog,
  type SeoCompareModel,
  type SeoComparePair,
} from '../../data/seo/catalog'

import { JsonLd } from './JsonLd'
import { NotFound } from './NotFound'
import './Pages.css'

const BASE_URL = 'https://compareintel.com'

function modelLink(model: SeoCompareModel, label?: string) {
  const text = label ?? model.name
  if (!model.modelPath) return text
  return <Link to={model.modelPath}>{text}</Link>
}

function breadcrumbLd(items: Array<{ name: string; path: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.path === '/' ? `${BASE_URL}/` : `${BASE_URL}${item.path}`,
    })),
  }
}

function pairWebPageLd(pair: SeoComparePair) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: pair.page.h1,
    description: pair.page.description,
    url: `${BASE_URL}${pair.path}`,
    mainEntity: {
      '@type': 'ItemList',
      name: pair.page.h1,
      itemListElement: pair.models.map((model, index) => {
        const item: Record<string, unknown> = {
          '@type': 'ListItem',
          position: index + 1,
          name: model.name,
        }
        if (model.modelPath) item.url = `${BASE_URL}${model.modelPath}`
        return item
      }),
    },
  }
}

function indexItemListLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: seoCatalog.compareIndex.h1,
    itemListElement: seoCatalog.comparePairs.map((pair, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: pair.page.h1,
      url: `${BASE_URL}${pair.path}`,
    })),
  }
}

export const CompareIndex: React.FC = () => {
  const page = seoCatalog.compareIndex

  return (
    <div className="seo-page">
      <JsonLd
        id="compare-index-breadcrumb"
        data={breadcrumbLd([
          { name: 'Home', path: '/' },
          { name: 'Comparisons', path: '/compare' },
        ])}
      />
      <JsonLd id="compare-index-itemlist" data={indexItemListLd()} />
      <div className="seo-page-container">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          <span className="breadcrumb-separator">/</span>
          <span aria-current="page">Comparisons</span>
        </nav>

        <article className="seo-page-content">
          <header className="seo-page-header">
            <h1>{page.h1}</h1>
            <p className="seo-page-intro">
              Side-by-side spec pages for model matchups. Each page uses the figures already in the
              CompareIntel catalog and opens the live comparison with both models selected.
            </p>
          </header>

          <section className="seo-section" aria-labelledby="compare-index-list-heading">
            <h2 id="compare-index-list-heading">Matchups</h2>
            <ul className="seo-compare-index-list">
              {seoCatalog.comparePairs.map(pair => (
                <li key={pair.path}>
                  <Link to={pair.path}>{pair.page.h1}</Link>
                  {pair.reason ? <span className="seo-compare-reason">{pair.reason}</span> : null}
                </li>
              ))}
            </ul>
          </section>

          <p className="last-updated seo-source-line">
            Last updated {seoCatalog.generatedAt} from the CompareIntel model registry
            {seoCatalog.sources.snapshotDate
              ? ` and an OpenRouter spec snapshot dated ${seoCatalog.sources.snapshotDate}`
              : ''}
            .
          </p>
        </article>
      </div>
    </div>
  )
}

export const ComparePage: React.FC = () => {
  const { pair: pairSlug } = useParams<{ pair: string }>()
  const pair = pairSlug ? getComparePairBySlug(pairSlug) : undefined

  if (!pair) {
    return <NotFound />
  }

  const [left, right] = pair.models
  const linkedModels = pair.models.filter(model => model.modelPath)
  const snapshotDate = seoCatalog.sources.snapshotDate

  return (
    <div className="seo-page">
      <JsonLd id="compare-webpage" data={pairWebPageLd(pair)} />
      <JsonLd
        id="compare-breadcrumb"
        data={breadcrumbLd([
          { name: 'Home', path: '/' },
          { name: 'Comparisons', path: '/compare' },
          { name: pair.page.h1, path: pair.path },
        ])}
      />
      <div className="seo-page-container seo-compare-container">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          <span className="breadcrumb-separator">/</span>
          <Link to="/compare">Comparisons</Link>
          <span className="breadcrumb-separator">/</span>
          <span aria-current="page">{pair.page.h1}</span>
        </nav>

        <article className="seo-page-content">
          <header className="seo-page-header">
            <h1>{pair.page.h1}</h1>
            {pair.reason ? <p className="seo-page-intro">{pair.reason}</p> : null}
            <p className="seo-model-cta-wrap">
              <Link to={pair.compareHref} className="cta-button primary seo-model-cta">
                Compare them live
              </Link>
            </p>
          </header>

          <section className="seo-section" aria-labelledby="compare-specs-heading">
            <h2 id="compare-specs-heading">Side-by-side specs</h2>
            <div className="seo-compare-scroll">
              <table className="methodology-table seo-compare-table">
                <thead>
                  <tr>
                    <th scope="col">Spec</th>
                    <th scope="col">{modelLink(left)}</th>
                    <th scope="col">{modelLink(right)}</th>
                  </tr>
                </thead>
                <tbody>
                  {pair.rows.map(row => (
                    <tr key={row.key}>
                      <th scope="row">{row.label}</th>
                      <td>{row.a ?? '—'}</td>
                      <td>{row.b ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {linkedModels.length > 0 && (
            <section className="seo-section" aria-labelledby="compare-model-pages-heading">
              <h2 id="compare-model-pages-heading">Model pages</h2>
              <ul className="seo-list">
                {linkedModels.map(model => (
                  <li key={model.id}>
                    <Link to={model.modelPath as string}>{model.name}</Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <p className="last-updated seo-source-line">
            Last updated {seoCatalog.generatedAt} from the CompareIntel model registry
            {snapshotDate ? ` and an OpenRouter spec snapshot dated ${snapshotDate}` : ''}. An em
            dash means that figure is not in those sources.
          </p>
        </article>
      </div>
    </div>
  )
}
