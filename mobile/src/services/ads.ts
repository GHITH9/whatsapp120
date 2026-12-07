/**
 * Rewarded Video Ad Service (Google AdMob integration with Expo Go fallback).
 * In EAS/native builds, uses react-native-google-mobile-ads RewardedAd.
 * In Expo Go or web simulators without native AdMob bindings, runs a timed
 * fallback simulation so the unlock flow can still be verified end-to-end.
 */

export interface RewardResult {
  completed: boolean;
  rewardNonce: string;
  adNetwork: string;
  watchedSeconds: number;
}

export async function showRewardedAdForCredit(
  onProgress?: (secondsRemaining: number) => void
): Promise<RewardResult> {
  try {
    // Dynamically resolve native AdMob SDK when running in a dev/production build
    const admob = require('react-native-google-mobile-ads');
    const { RewardedAd, RewardedAdEventType, TestIds } = admob;

    const adUnitId = __DEV__
      ? TestIds.REWARDED
      : process.env.EXPO_PUBLIC_ADMOB_REWARDED_ID || TestIds.REWARDED;

    return await new Promise<RewardResult>((resolve, reject) => {
      const rewarded = RewardedAd.createForAdRequest(adUnitId, {
        requestNonPersonalizedAdsOnly: true,
      });

      let earnedReward = false;

      const unsubLoaded = rewarded.addAdEventListener(
        RewardedAdEventType.LOADED,
        () => {
          rewarded.show();
        }
      );

      const unsubEarned = rewarded.addAdEventListener(
        RewardedAdEventType.EARNED_REWARD,
        () => {
          earnedReward = true;
          unsubLoaded();
          unsubEarned();
          resolve({
            completed: true,
            rewardNonce: `admob_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
            adNetwork: 'admob',
            watchedSeconds: 15,
          });
        }
      );

      rewarded.load();

      // Safety timeout if ad fails to fill within 12s
      setTimeout(() => {
        if (!earnedReward) {
          unsubLoaded();
          unsubEarned();
          reject(new Error('Ad failed to fill. Please try again.'));
        }
      }, 12000);
    });
  } catch {
    // Graceful fallback for Expo Go (native AdMob module not linked)
    for (let sec = 5; sec > 0; sec--) {
      onProgress?.(sec);
      await new Promise((r) => setTimeout(r, 1000));
    }
    onProgress?.(0);
    return {
      completed: true,
      rewardNonce: `expo_dev_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
      adNetwork: 'admob-sandbox',
      watchedSeconds: 5,
    };
  }
}
