import { Component, Input } from '@angular/core';
import { MatProgressBar } from '@angular/material/progress-bar';
import { AssetService } from '../../services/asset.service';

@Component({
  selector: 'tc-loading-progress',
  imports: [MatProgressBar],
  template: `
    <h2>{{ heading }}</h2>
    <img [src]="imgSrc" alt="" class="progress-image" [style.left.%]="progress"
      [style.--image-offset]="-progress + '%'" />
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
    .progress-image {
      align-self: start;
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
      .progress-image {
        /* Travel from the left edge to the right edge inside the bar. */
        width: min(250px, 48vw, 32dvh);
        height: auto;
        transform: translateX(var(--image-offset));
        transition: left 0.2s linear, transform 0.2s linear;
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
