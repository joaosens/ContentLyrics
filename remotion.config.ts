import { Config } from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg');
Config.setOverwriteOutput(true);
Config.setPublicDir('./assets');
Config.setConcurrency(1);
Config.setOffthreadVideoCacheSizeInBytes(256 * 1024 * 1024);
