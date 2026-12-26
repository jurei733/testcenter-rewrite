import { Component, Input } from '@angular/core';
import { MatProgressBar } from '@angular/material/progress-bar';
import { AssetService } from '../../services/asset.service';

@Component({
  selector: 'tc-loading-progress',
  imports: [MatProgressBar],
  template: `
    <h2>{{ heading }}</h2>
    <div class="image-track">
      <img [src]="imgSrc" alt="" class="progress-image" [style.left.%]="progress" />
    </div>
    <mat-progress-bar [value]="progress" [attr.aria-label]="heading"></mat-progress-bar>
    <p class="loading-progress-text">{{ progress.toFixed(0) }}%</p>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 64px;
    }
    h2 {
      font-size: 57px;
      font-weight: 400;
    }
    .image-track {
      align-self: start;
      width: 100%;
    }
    .progress-image {
      display: block;
      width: 250px;
      height: 250px;
      aspect-ratio: 1/1;
      position: relative;
      transform: translateX(-50%);
      transition: left 0.2s linear;
      object-fit: contain;
    }
    .loading-progress-text {
      margin-top: -20px;
      font-size: 30px;
    }
    @media (max-width: 700px), (max-height: 699px) {
      :host {
        width: min(90%, 434px);
        gap: clamp(6px, 4dvh, 32px);
      }
      h2, .loading-progress-text {
        margin: 0;
        text-align: center;
        line-height: 1.2;
      }
      h2 {
        font-size: clamp(20px, min(7.5vw, 8dvh), 44px);
      }
      .image-track {
        /* Reserve space for the illustration even during a rotation.
           Only the percentage animates, never the offset at the edge. */
        --image-size: min(250px, 48vw, 32dvh);
        width: calc(100% - var(--image-size));
      }
      .progress-image {
        width: var(--image-size);
        height: auto;
        transform: none;
      }
      .loading-progress-text {
        font-size: clamp(18px, 5dvh, 26px);
      }
    }
  `
})
export class LoadingProgressComponent {
  @Input() progress: number = 0;
  @Input() heading: string = '';

  protected readonly imgSrc = this.assetService.getAssetSrc('loadingProgress');

  constructor(private assetService: AssetService) { }
}
