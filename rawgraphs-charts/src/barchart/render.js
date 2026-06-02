import * as d3 from 'd3'
import rough from 'roughjs'
import { legend, dateFormats } from '@rawgraphs/rawgraphs-core'
import * as d3Gridding from 'd3-gridding'
import '../d3-styles.js'

export function render(
  svgNode,
  data,
  visualOptions,
  mapping,
  originalData,
  styles
) {
  const {
    width,
    height,
    background,
    marginTop,
    marginRight,
    marginBottom,
    marginLeft,
    padding,
    barsOrientation,
    sortBarsBy,
    columnsNumber,
    useSameScale,
    sortSeriesBy,
    showSeriesLabels,
    repeatAxesLabels,
    showGrid,
    colorScale,
    showLegend,
    legendWidth,
    // rough.js options (add these to your visualOptions schema)
    roughness = 1.5,
    bowing = 0.8,
    roughFillStyle = 'hachure',
    roughFillWeight = 0.8,
    roughHachureAngle = -41,
    roughHachureGap = 4,
    roughStrokeWidth = 1.2,
  } = visualOptions

  const margin = {
    top: marginTop,
    right: marginRight,
    bottom: marginBottom,
    left: marginLeft,
  }

  const horizontalBars = { horizontal: true, vertical: false }[barsOrientation]

  // ─── Rough.js setup ───────────────────────────────────────────────────────
  const rc = rough.svg(svgNode)

  const roughOptions = (color) => ({
    roughness,
    bowing,
    fillStyle: roughFillStyle,
    fillWeight: roughFillWeight,
    hachureAngle: roughHachureAngle,
    hachureGap: roughHachureGap,
    strokeWidth: roughStrokeWidth,
    stroke: color,
    fill: color,
  })
  // ──────────────────────────────────────────────────────────────────────────

  if (mapping.bars.dataType.type === 'date') {
    const timeFormat = d3.timeFormat(
      dateFormats[mapping.bars.dataType.dateFormat]
    )
    data.forEach((d) => {
      d.bars = timeFormat(Date.parse(d.bars))
    })
  }

  const nestedData = d3
    .groups(data, (d) => d.series)
    .map((d) => ({ data: d, totalSize: d3.sum(d[1], (d) => d.size) }))

  const seriesSortings = {
    totalDescending: (a, b) => d3.descending(a.totalSize, b.totalSize),
    totalAscending:  (a, b) => d3.ascending(a.totalSize, b.totalSize),
    name:            (a, b) => d3.ascending(a.data[0], b.data[0]),
  }
  nestedData.sort(seriesSortings[sortSeriesBy])

  d3.select(svgNode)
    .append('rect')
    .attr('width', showLegend ? width + legendWidth : width)
    .attr('height', height)
    .attr('x', 0)
    .attr('y', 0)
    .attr('fill', background)
    .attr('id', 'background')

  const gridding = d3Gridding
    .gridding()
    .size([width, height])
    .mode('grid')
    .padding(0)
    .cols(mapping.series.value ? columnsNumber : 1)

  const griddingData = gridding(nestedData)

  const svg = d3.select(svgNode).append('g').attr('id', 'viz')

  const series = svg
    .selectAll('g')
    .data(griddingData)
    .join('g')
    .attr('id', (d) => d.data[0])
    .attr('transform', (d) => 'translate(' + d.x + ',' + d.y + ')')

  let originalDomain = d3.extent(data, (d) => d.size)
  let sizeDomain =
    originalDomain[0] > 0 ? [0, originalDomain[1]] : originalDomain

  const barsSortings = {
    totalDescending: (a, b) => d3.descending(a[1], b[1]),
    totalAscending:  (a, b) => d3.ascending(a[1], b[1]),
    name:            (a, b) => d3.ascending(a[0], b[0]),
    original:        ()     => true,
  }

  const barsDomain = d3
    .rollups(
      data,
      (v) => d3.sum(v, (d) => d.size),
      (d) => d.bars
    )
    .sort(barsSortings[sortBarsBy])
    .map((d) => d[0])

  if (showGrid) {
    svg
      .append('g')
      .attr('id', 'grid')
      .selectAll('rect')
      .data(griddingData)
      .enter()
      .append('rect')
      .attr('x', (d) => d.x)
      .attr('y', (d) => d.y)
      .attr('width', (d) => d.width)
      .attr('height', (d) => d.height)
      .attr('fill', 'none')
      .attr('stroke', '#ccc')
  }

  series.each(function (d, seriesIndex) {
    const selection = d3
      .select(this)
      .append('g')
      .attr('transform', 'translate(' + margin.left + ',' + margin.top + ')')

    const seriesWidth  = d.width  - margin.right - margin.left
    const seriesHeight = d.height - margin.top   - margin.bottom

    if (
      padding * barsDomain.length >
      (horizontalBars ? seriesHeight : seriesWidth)
    ) {
      throw new Error(
        'Padding is too high, decrease it in the panel "chart" > "Padding"'
      )
    }

    const barScale = d3
      .scaleBand()
      .range([0, horizontalBars ? seriesHeight : seriesWidth])
      .domain(barsDomain)
      .padding(
        padding /
          ((horizontalBars ? seriesHeight : seriesWidth) / barsDomain.length)
      )

    const seriesDomain = d3.extent(d.data[1], (d) => d.size)

    const sizeScale = d3
      .scaleLinear()
      .domain(useSameScale ? sizeDomain : seriesDomain)
      .nice()
      .range(horizontalBars ? [0, seriesWidth] : [seriesHeight, 0])

    // ─── Rough.js bar rendering ─────────────────────────────────────────────
    // We append a <g> to hold all bar nodes, then use rc.rectangle() instead
    // of D3's join('rect'). The parent <g> already has the series translate,
    // so x/y coords here are in local (series-relative) space — same values
    // you'd pass to .attr('x') and .attr('y') on a normal D3 rect.
    const barsGroup = selection.append('g').attr('class', 'bars')

    d.data[1].forEach((barDatum) => {
      const x = horizontalBars
        ? sizeScale(Math.min(0, barDatum.size))
        : barScale(barDatum.bars)

      const y = horizontalBars
        ? barScale(barDatum.bars)
        : sizeScale(Math.max(0, barDatum.size))

      // Guard against zero-size bars — Rough.js throws on w=0 or h=0
      const w = Math.max(
        1,
        horizontalBars
          ? Math.abs(sizeScale(barDatum.size) - sizeScale(0))
          : barScale.bandwidth()
      )

      const h = Math.max(
        1,
        horizontalBars
          ? barScale.bandwidth()
          : Math.abs(sizeScale(barDatum.size) - sizeScale(0))
      )

      const color   = colorScale(barDatum.color)
      const barNode = rc.rectangle(x, y, w, h, roughOptions(color))

      // rc.rectangle() returns a real SVG <g> element — append it directly
      barNode.setAttribute('id', `${barDatum.series} - ${barDatum.bars}`)
      barsGroup.node().appendChild(barNode)
    })
    // ────────────────────────────────────────────────────────────────────────

    if (horizontalBars) {
      const xAxis = selection
        .append('g')
        .attr('id', 'xAxis')
        .attr('transform', 'translate(0,' + seriesHeight + ')')
        .call(d3.axisBottom(sizeScale))
        .call((g) =>
          g
            .append('text')
            .attr('font-family', 'Arial, sans-serif')
            .attr('font-size', 10)
            .attr('x', seriesWidth)
            .attr('dy', -5)
            .attr('fill', 'black')
            .attr('font-weight', 'bold')
            .attr('text-anchor', 'end')
            .attr(
              'display',
              seriesIndex === 0 || repeatAxesLabels ? null : 'none'
            )
            .text(() =>
              mapping['size'].value
                ? `${mapping['size'].value} [${mapping.size.config.aggregation}]`
                : ''
            )
        )

      const yAxis = selection
        .append('g')
        .attr('id', 'yAxis')
        .attr('transform', 'translate(' + sizeScale(0) + ',0)')
        .call(d3.axisLeft(barScale).tickSizeOuter(0))
        .call((g) =>
          g
            .append('text')
            .attr('font-family', 'Arial, sans-serif')
            .attr('font-size', 10)
            .attr('x', 4)
            .attr('fill', 'black')
            .attr('font-weight', 'bold')
            .attr('text-anchor', 'start')
            .attr('dominant-baseline', 'hanging')
            .attr(
              'display',
              seriesIndex === 0 || repeatAxesLabels ? null : 'none'
            )
            .text(mapping['bars'].value)
        )
    } else {
      const xAxis = selection
        .append('g')
        .attr('id', 'xAxis')
        .attr('transform', 'translate(0,' + sizeScale(0) + ')')
        .call(d3.axisBottom(barScale).tickSizeOuter(0))
        .call((g) =>
          g
            .append('text')
            .attr('x', seriesWidth)
            .attr('y', -4)
            .attr('text-anchor', 'end')
            .attr(
              'display',
              seriesIndex === 0 || repeatAxesLabels ? null : 'none'
            )
            .text(mapping['bars'].value)
            .styles(styles.axisLabel)
        )

      const yAxis = selection
        .append('g')
        .attr('id', 'yAxis')
        .call(d3.axisLeft(sizeScale))
        .call((g) =>
          g
            .append('text')
            .attr('x', 4)
            .attr('text-anchor', 'start')
            .attr('dominant-baseline', 'hanging')
            .attr(
              'display',
              seriesIndex === 0 || repeatAxesLabels ? null : 'none'
            )
            .text(() =>
              mapping['size'].value
                ? `${mapping['size'].value} [${mapping.size.config.aggregation}]`
                : ''
            )
            .styles(styles.axisLabel)
        )
    }

    if (showSeriesLabels) {
      d3.select(this)
        .append('text')
        .text((d) => d.data[0])
        .attr('y', 4)
        .attr('x', 4)
        .styles(styles.seriesLabel)
    }
  })

  if (showLegend) {
    const legendLayer = d3
      .select(svgNode)
      .append('g')
      .attr('id', 'legend')
      .attr('transform', `translate(${width},${marginTop})`)

    const chartLegend = legend().legendWidth(legendWidth)

    if (mapping.color.value) {
      chartLegend.addColor(mapping.color.value, colorScale)
    }

    legendLayer.call(chartLegend)
  }
}
