#pragma once

#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>
#import "PluginManifest.h"

NS_ASSUME_NONNULL_BEGIN

@class PluginScope;

@protocol HostScope <NSObject>
@optional
@property (nonatomic, copy, readonly) NSString *modulePath;
@property (nonatomic, copy, readonly) NSString *storageRootPath;
@end

@protocol Plugin <NSObject>
@required
- (void)start:(PluginScope *)scope;
@optional
- (void)stop:(PluginScope *)scope;
- (void)stop;
@property (nonatomic, strong, readonly) PluginManifest *manifest;
@end

@interface PluginScope : NSObject <HostScope>

@property (nonatomic, strong, readonly) PluginManifest *manifest;
@property (nonatomic, copy, readonly) NSString *pluginDir;
@property (nonatomic, copy, readonly) NSString *storageDir;
@property (nonatomic, copy, readonly) NSString *storagePath;
@property (nonatomic, assign, readonly, getter=isEnabled) BOOL enabled;
@property (nonatomic, assign, readonly, getter=isStartedLate) BOOL startedLate;

/**
 * Satisfied dependency plugin ids, mirroring Android's linked class loaders:
 * only these plugins' classes are visible through [dependencyClass:name:].
 */
@property (nonatomic, copy, readonly) NSArray<NSString *> *dependencies;

/** The host app. On iOS this is the shared `UIApplication`. */
@property (nonatomic, readonly) UIApplication *appContext;
/** Topmost view controller right now, or `nil` when no window exists yet. */
@property (nonatomic, readonly) UIViewController *appActivity;

- (instancetype)init NS_UNAVAILABLE;
+ (instancetype) new NS_UNAVAILABLE;

- (instancetype)initWithManifest:(PluginManifest *)manifest;
- (void)setPluginDir:(NSString *)pluginDir;
- (void)setStoragePath:(NSString *)storagePath;
- (void)setStorageDir:(NSString *)storageDir;
- (void)setEnabled:(BOOL)enabled;
- (void)setStartedLate:(BOOL)startedLate;
- (void)setDependencies:(NSArray<NSString *> *)dependencies;
- (void)setDependencyClasses:(NSDictionary<NSString *, NSDictionary<NSString *, Class> *> *)dependencyClasses;

/** Whether `pluginId` is a satisfied dependency (required and present, or optional and present). */
- (BOOL)hasDependency:(NSString *)pluginId;

- (nullable Class)dependencyClass:(NSString *)pluginId name:(NSString *)className;

- (void)requireReload;
- (void)stop;
- (void)disable;

@end

NS_ASSUME_NONNULL_END
